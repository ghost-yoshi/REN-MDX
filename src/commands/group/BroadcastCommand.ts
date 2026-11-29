import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import type { BroadcastNotifier } from '../../services/BroadcastService.ts';
import { truncate } from '../../utils/text.ts';

const INVITE_PATTERN = /chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/i;
const MAX_MESSAGE_LENGTH = 4_000;

export class BroadcastCommand extends Command {
  readonly name = 'broadcast';
  readonly aliases = ['bcast', 'diffusion', 'diffuser'];
  readonly category = 'group';
  override readonly scope = 'any';
  readonly description = 'Send a private message to every member of a target group';
  readonly usage =
    '.broadcast [group link or JID] [--with-admins] [--test] <message>';
  readonly examples = [
    '.broadcast Hello, I am contacting you about the group…',
    '.broadcast https://chat.whatsapp.com/ABCDEF Hello everyone',
    '.broadcast --test This is a test',
    '.broadcast confirm A1B2C3',
  ];
  override readonly cooldownMs = 15_000;

  async execute(context: CommandContext): Promise<void> {
    const args = [...context.args];
    const sub = args[0]?.toLowerCase();

    switch (sub) {
      case 'confirmer':
      case 'confirm':
        await this.confirm(context, args[1]);
        return;
      case 'annuler':
      case 'cancel':
        await this.cancel(context, args[1]);
        return;
      case 'stop':
        await this.stop(context);
        return;
      case 'statut':
      case 'status':
      case 'state':
        await this.status(context);
        return;
      default:
        await this.prepare(context);
    }
  }

  private async prepare(context: CommandContext): Promise<void> {
    // On découpe la saisie brute token par token afin de préserver les retours à la ligne du message.
    let rest = context.rawArgs;
    const peek = (): string | undefined => rest.match(/^\s*(\S+)/)?.[1];
    const consume = (): void => {
      rest = rest.replace(/^\s*\S+\s*/, '');
    };

    let targetJid: string | null = null;
    const first = peek();

    if (first) {
      const invite = first.match(INVITE_PATTERN)?.[1];
      if (invite) {
        consume();
        try {
          const metadata = await context.sock.groupGetInviteInfo(invite);
          targetJid = metadata.id;
        } catch {
          throw new UserError('Lien d’invitation invalide ou expiré.');
        }
      } else if (first.endsWith('@g.us')) {
        targetJid = first;
        consume();
      }
    }

    if (!targetJid) {
      if (!context.isGroup) {
        throw new UserError(
          'En message privé, précisez le groupe ciblé par son lien d’invitation ou son JID ' +
            '(par exemple *.diffusion https://chat.whatsapp.com/… Votre message*).',
        );
      }
      targetJid = context.chatJid;
    }

    let includeAdmins = false;
    let testOnly = false;
    while (peek()?.startsWith('--')) {
      const flag = peek()!.toLowerCase();
      consume();
      if (
        ['--avec-admins', '--admins', '--avec-administrateurs', '--with-admins'].includes(flag)
      ) {
        includeAdmins = true;
      } else if (['--test', '--simulation'].includes(flag)) {
        testOnly = true;
      } else {
        throw new UserError(`Option inconnue : *${flag}* (utilisez --avec-admins ou --test).`);
      }
    }

    const message = rest.trim();
    if (!message) {
      throw new UserError(
        `Indiquez le message à diffuser. Exemple : *${context.prefix}diffusion Bonjour à tous*.`,
      );
    }
    if (message.length > MAX_MESSAGE_LENGTH) {
      throw new UserError(`Message trop long (${message.length} caractères, maximum ${MAX_MESSAGE_LENGTH}).`);
    }

    if (!context.permissions.isOwner(context.senderJid)) {
      const isAdmin = await context.groups.isAdmin(targetJid, context.senderJid);
      if (!isAdmin) {
        throw new UserError(
          'Vous devez être administrateur du groupe ciblé (ou propriétaire du bot) pour lancer une diffusion.',
        );
      }
    }

    const { draft, excluded, truncated } = await context.broadcast.prepare({
      chatJid: targetJid,
      authorJid: context.senderJid,
      text: message,
      includeAdmins,
      testOnly,
    });

    const minutes = Math.round(context.config.broadcast.draftTtlMs / 60_000);
    const lines = [
      `📣 *Diffusion préparée* — code *${draft.id}*`,
      '',
      `• Groupe : *${draft.chatName}*`,
      `• Destinataires : *${draft.recipients.length}*`,
      `• Exclus : *${excluded + truncated}* (administrateurs, vous-même, non joignables)`,
      `• Message : ${truncate(message, 300)}`,
      `• Expire dans : ${minutes} min`,
    ];

    if (testOnly) {
      lines.push('', '🧪 *Mode test* : le message vous sera envoyé uniquement à vous.');
    }
    if (draft.personalized) {
      lines.push('', '✨ La variable *{nom}* sera remplacée par le nom de chaque destinataire.');
    }
    if (truncated > 0) {
      lines.push(
        '',
        `⚠️ Plafond de ${context.config.broadcast.maxRecipients} destinataires atteint : ` +
          `${truncated} membre(s) ne recevront pas ce message.`,
      );
    }

    lines.push(
      '',
      '⚠️ Envoi en privé avec un délai de quelques secondes entre chaque message. ' +
        'Un message identique à des centaines de personnes peut limiter votre compte : ' +
        'personnalisez le texte avec {nom} et évitez les liens suspects.',
      '',
      `Pour lancer : *${context.prefix}diffusion confirmer ${draft.id}*`,
      `Pour annuler : *${context.prefix}diffusion annuler ${draft.id}*`,
    );

    await context.reply(lines.join('\n'));
  }

  private async confirm(context: CommandContext, code?: string): Promise<void> {
    const draftId = code?.trim().toUpperCase();
    if (!draftId) {
      throw new UserError(`Indiquez le code : *${context.prefix}diffusion confirmer ABC123*.`);
    }

    const draft = await context.broadcast.confirm(
      draftId,
      context.senderJid,
      this.createNotifier(context),
    );

    await context.reply(
      `🚀 Diffusion *${draft.id}* lancée vers *${draft.recipients.length}* membre(s).\n` +
        'Vous recevrez la progression et le bilan en message privé.\n' +
        `Pour interrompre : *${context.prefix}diffusion stop*`,
    );
  }

  private async cancel(context: CommandContext, code?: string): Promise<void> {
    const draftId = code?.trim().toUpperCase();
    if (!draftId) {
      throw new UserError(`Indiquez le code : *${context.prefix}diffusion annuler ABC123*.`);
    }
    await context.broadcast.cancel(draftId, context.senderJid);
    await context.reply(`🗑️ Diffusion *${draftId}* annulée.`);
  }

  private async stop(context: CommandContext): Promise<void> {
    const stopped = context.broadcast.stop(context.senderJid);
    if (!stopped) {
      await context.reply('Aucune diffusion en cours ne vous appartient.');
      return;
    }
    await context.reply(`⏹️ Arrêt demandé pour la diffusion *${stopped}*. Le bilan arrive.`);
  }

  private async status(context: CommandContext): Promise<void> {
    const running = context.broadcast.runningId;
    const drafts = await context.broadcastRepo.listByAuthor(context.senderJid);
    const lines: string[] = [];

    if (running) {
      lines.push(`⏳ Diffusion en cours : *${running}*`);
    } else {
      lines.push('💤 Aucune diffusion en cours.');
    }

    if (drafts.length > 0) {
      lines.push('', '*Vos diffusions en attente :*');
      for (const draft of drafts.slice(0, 5)) {
        lines.push(
          `• *${draft.id}* — ${draft.chatName} — ${draft.recipients.length} destinataire(s) — ` +
            `${draft.status === 'draft' ? 'à confirmer' : draft.status}`,
        );
      }
    }

    if (context.config.broadcast.dryRun) {
      lines.push('', '🧪 Mode test global actif : aucun message ne sera réellement envoyé.');
    }
    await context.reply(lines.join('\n'));
  }

  private createNotifier(context: CommandContext): BroadcastNotifier {
    return async (text: string) => {
      try {
        await context.sock.sendMessage(context.senderJid, { text });
      } catch (error) {
        context.logger.debug({ error }, 'Rapport de diffusion non envoyé en privé, repli sur la discussion');
        await context.sock.sendMessage(context.chatJid, { text });
      }
    };
  }
}
