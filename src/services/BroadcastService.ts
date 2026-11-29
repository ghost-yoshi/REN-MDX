import { randomBytes } from 'node:crypto';
import type { WASocket } from '@whiskeysockets/baileys';
import type { BotConfig } from '../config.ts';
import { UserError } from '../core/UserError.ts';
import type {
  BroadcastDraft,
  BroadcastRecipient,
  BroadcastRepository,
  BroadcastStats,
} from '../database/BroadcastRepository.ts';
import { randomBetween, sleep } from '../utils/delay.ts';
import { displayJid, isSameUser, userNumber } from '../utils/jid.ts';
import type { Logger } from '../utils/logger.ts';
import { formatDuration, truncate } from '../utils/text.ts';
import type { GroupService } from './GroupService.ts';

export type BroadcastNotifier = (text: string) => Promise<unknown>;

export interface PrepareBroadcastOptions {
  chatJid: string;
  authorJid: string;
  text: string;
  includeAdmins: boolean;
  testOnly: boolean;
}

export interface PreparedBroadcast {
  draft: BroadcastDraft;
  excluded: number;
  truncated: number;
}

const MAX_TEXT_LENGTH = 4_000;

/**
 * Diffusion ciblée : envoie un même message en privé à chaque membre
 * joignable d'un groupe, avec délais, pauses et rapports de progression.
 */
export class BroadcastService {
  private activeJob: { id: string; authorJid: string; controller: AbortController } | null = null;
  private readonly existenceCache = new Map<string, boolean>();

  constructor(
    private readonly getSocket: () => WASocket,
    private readonly config: BotConfig,
    private readonly logger: Logger,
    private readonly groups: GroupService,
    private readonly repository: BroadcastRepository,
  ) {}

  get runningId(): string | null {
    return this.activeJob?.id ?? null;
  }

  async prepare(options: PrepareBroadcastOptions): Promise<PreparedBroadcast> {
    const text = options.text.trim();
    if (!text) {
      throw new UserError('Indiquez le message à diffuser après la commande.');
    }
    if (text.length > MAX_TEXT_LENGTH) {
      throw new UserError(`Message trop long (${text.length} caractères, maximum ${MAX_TEXT_LENGTH}).`);
    }
    if (this.activeJob) {
      throw new UserError(`Une diffusion est déjà en cours (code *${this.activeJob.id}*).`);
    }
    if (!options.chatJid.endsWith('@g.us')) {
      throw new UserError('La cible doit être un groupe WhatsApp.');
    }

    await this.repository.prune();

    const previous = await this.repository.lastForChat(options.chatJid);
    if (previous && previous.status !== 'cancelled' && !previous.testOnly) {
      const elapsed = Date.now() - previous.createdAt;
      if (elapsed < this.config.broadcast.cooldownMs) {
        const wait = this.config.broadcast.cooldownMs - elapsed;
        throw new UserError(
          `Une diffusion a déjà été préparée dans ce groupe il y a peu. Réessayez dans ${formatDuration(wait)}.`,
        );
      }
    }

    let chatName: string;
    try {
      const metadata = await this.groups.metadata(options.chatJid, true);
      chatName = metadata.subject || 'Groupe sans nom';
    } catch (error) {
      this.logger.debug({ error, chatJid: options.chatJid }, 'Métadonnées du groupe cible indisponibles');
      throw new UserError(
        'Impossible de lire ce groupe : le bot doit en être membre pour récupérer la liste des participants.',
      );
    }

    const targets = await this.groups.dmTargets(options.chatJid);
    if (targets.length === 0) {
      throw new UserError('Aucun membre joignable en privé dans ce groupe.');
    }

    const eligible = targets.filter(
      (target) =>
        !isSameUser(target.jid, options.authorJid) &&
        (options.includeAdmins || !target.isAdmin),
    );
    const excluded = targets.length - eligible.length;

    let recipients: BroadcastRecipient[];
    let truncated = 0;
    if (options.testOnly) {
      recipients = [{ jid: options.authorJid, name: 'test' }];
    } else if (eligible.length > this.config.broadcast.maxRecipients) {
      truncated = eligible.length - this.config.broadcast.maxRecipients;
      recipients = eligible.slice(0, this.config.broadcast.maxRecipients);
    } else {
      recipients = eligible;
    }

    if (recipients.length === 0) {
      throw new UserError(
        'Aucun destinataire retenu : tous les membres joignables sont administrateurs ou vous-même.',
      );
    }

    let id = this.generateId();
    while (await this.repository.get(id)) id = this.generateId();

    const now = Date.now();
    const draft: BroadcastDraft = {
      id,
      chatJid: options.chatJid,
      chatName,
      authorJid: options.authorJid,
      text,
      personalized: /\{nom\}/i.test(text),
      testOnly: options.testOnly,
      recipients,
      stats: { sent: 0, failed: 0, skipped: excluded + truncated, total: recipients.length },
      status: 'draft',
      createdAt: now,
      expiresAt: now + this.config.broadcast.draftTtlMs,
    };

    await this.repository.create(draft);
    this.logger.info(
      { id: draft.id, chatJid: draft.chatJid, recipients: recipients.length, excluded, truncated },
      'Diffusion préparée',
    );

    return { draft, excluded, truncated };
  }

  async confirm(draftId: string, authorJid: string, notify: BroadcastNotifier): Promise<BroadcastDraft> {
    const draft = await this.repository.get(draftId);
    if (!draft) {
      throw new UserError(
        `Aucune diffusion avec le code *${draftId}*. Vérifiez le code ou préparez une nouvelle diffusion.`,
      );
    }
    if (!isSameUser(draft.authorJid, authorJid)) {
      throw new UserError('Cette diffusion a été préparée par quelqu’un d’autre.');
    }
    if (draft.status === 'running') {
      throw new UserError('Cette diffusion est déjà en cours d’envoi.');
    }
    if (draft.status !== 'draft') {
      throw new UserError('Cette diffusion a déjà été traitée. Préparez-en une nouvelle.');
    }
    if (draft.expiresAt < Date.now()) {
      draft.status = 'cancelled';
      await this.repository.save(draft);
      throw new UserError('Cette diffusion a expiré. Préparez-en une nouvelle.');
    }

    if (this.activeJob) {
      throw new UserError(`Une diffusion est déjà en cours (code *${this.activeJob.id}*).`);
    }

    draft.status = 'running';
    draft.startedAt = Date.now();
    await this.repository.save(draft);

    // Le verrou est posé de façon synchrone pour éviter deux diffusions simultanées.
    const controller = new AbortController();
    this.activeJob = { id: draft.id, authorJid: draft.authorJid, controller };
    void this.run(draft, notify, controller);
    return draft;
  }

  async cancel(draftId: string, authorJid: string): Promise<void> {
    const draft = await this.repository.get(draftId);
    if (!draft) throw new UserError(`Aucune diffusion avec le code *${draftId}*.`);
    if (!isSameUser(draft.authorJid, authorJid)) {
      throw new UserError('Cette diffusion a été préparée par quelqu’un d’autre.');
    }
    if (draft.status !== 'draft') {
      throw new UserError('Cette diffusion a déjà été traitée.');
    }
    draft.status = 'cancelled';
    await this.repository.save(draft);
    await this.repository.archive(draft);
  }

  stop(authorJid: string): string | null {
    if (!this.activeJob) return null;
    if (!isSameUser(this.activeJob.authorJid, authorJid)) return null;
    const job = this.activeJob;
    job.controller.abort();
    return job.id;
  }

  private async run(
    draft: BroadcastDraft,
    notify: BroadcastNotifier,
    controller: AbortController,
  ): Promise<void> {
    this.existenceCache.clear();

    const settings = this.config.broadcast;
    const stats: BroadcastStats = { sent: 0, failed: 0, skipped: 0, total: draft.recipients.length };
    const failures: string[] = [];
    const startedAt = Date.now();

    const notifySafe = async (text: string): Promise<void> => {
      try {
        await notify(text);
      } catch (error) {
        this.logger.debug({ error, draftId: draft.id }, 'Rapport de diffusion non délivré');
      }
    };

    try {
      const socket = this.getSocket();
      const mode = settings.dryRun ? ' *(mode test : aucun envoi réel)*' : '';
      await notifySafe(
        `🚀 Diffusion *${draft.id}* lancée vers *${draft.recipients.length}* membre(s) de *${draft.chatName}*${mode}.`,
      );

      for (const recipient of draft.recipients) {
        if (controller.signal.aborted) break;

        if (settings.dryRun) {
          stats.skipped += 1;
          continue;
        }

        if (!draft.testOnly && !(await this.exists(recipient.jid))) {
          stats.skipped += 1;
          failures.push(`${displayJid(recipient.jid)} : aucun compte WhatsApp`);
          continue;
        }

        try {
          await socket.presenceSubscribe(recipient.jid).catch(() => undefined);
          const body = draft.personalized
            ? draft.text.replace(/\{nom\}/gi, recipient.name || displayJid(recipient.jid))
            : draft.text;
          const sent = await socket.sendMessage(recipient.jid, { text: body });
          if (sent) {
            stats.sent += 1;
          } else {
            stats.failed += 1;
            failures.push(`${displayJid(recipient.jid)} : envoi non confirmé`);
          }
        } catch (error) {
          stats.failed += 1;
          failures.push(
            `${displayJid(recipient.jid)} : ${truncate(
              error instanceof Error ? error.message : String(error),
              120,
            )}`,
          );
          this.logger.debug({ error, jid: recipient.jid, draftId: draft.id }, 'Envoi de diffusion échoué');
        }

        const processed = stats.sent + stats.failed + stats.skipped;
        if (processed % settings.progressEvery === 0) {
          draft.stats = { ...stats };
          await this.repository.save(draft);
          await notifySafe(
            `📊 Diffusion *${draft.id}* : ${processed}/${stats.total} traités — ${stats.sent} envoyés, ${stats.failed} échecs.`,
          );
        }

        if (processed % settings.pauseEvery === 0) {
          await sleep(randomBetween(settings.pauseMinMs, settings.pauseMaxMs));
        } else {
          await sleep(randomBetween(settings.minDelayMs, settings.maxDelayMs));
        }
      }
    } finally {
      const interrupted = controller.signal.aborted;
      const duration = formatDuration(Date.now() - startedAt);
      draft.stats = { ...stats };
      draft.failures = failures.slice(0, 100);
      draft.status = interrupted ? 'cancelled' : 'done';
      draft.finishedAt = Date.now();

      try {
        await this.repository.save(draft);
        await this.repository.archive(draft);
      } catch (error) {
        this.logger.error({ error, draftId: draft.id }, 'Sauvegarde du bilan de diffusion impossible');
      }

      if (this.activeJob?.id === draft.id) this.activeJob = null;
      this.existenceCache.clear();

      const heading = interrupted
        ? `⏹️ Diffusion *${draft.id}* interrompue`
        : settings.dryRun
          ? `🧪 Simulation *${draft.id}* terminée (aucun message envoyé)`
          : `✅ Diffusion *${draft.id}* terminée`;

      const failureLines = failures.slice(0, 10).map((line) => `• ${line}`);
      const rest = failures.length > 10 ? `\n… et ${failures.length - 10} autre(s).` : '';
      await notifySafe(
        `${heading}\n\n` +
          `Groupe : *${draft.chatName}*\n` +
          `Envoyés : *${stats.sent}*\n` +
          `Échecs : *${stats.failed}*\n` +
          `Ignorés : *${stats.skipped}*\n` +
          `Durée : ${duration}` +
          (failureLines.length > 0 ? `\n\n*Détails :*\n${failureLines.join('\n')}${rest}` : ''),
      );
      this.logger.info(
        { id: draft.id, ...stats, interrupted, dryRun: settings.dryRun },
        'Diffusion terminée',
      );
    }
  }

  private generateId(): string {
    return randomBytes(3).toString('hex').toUpperCase();
  }

  private async exists(jid: string): Promise<boolean> {
    if (!this.config.broadcast.verifyNumbers) return true;
    const key = userNumber(jid);
    const cached = this.existenceCache.get(key);
    if (cached !== undefined) return cached;
    try {
      const results = await this.getSocket().onWhatsApp(jid);
      const exists = Boolean(results?.[0]?.exists);
      this.existenceCache.set(key, exists);
      return exists;
    } catch (error) {
      this.logger.debug({ error, jid }, 'Vérification du compte WhatsApp impossible');
      return true;
    }
  }
}
