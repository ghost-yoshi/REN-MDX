import type { WAMessage, WASocket } from '@whiskeysockets/baileys';
import type { CommandRegistry } from '../core/CommandRegistry.ts';
import type { ParsedMessage } from '../core/types.ts';
import type { ActivityRepository } from '../database/ActivityRepository.ts';
import type { BotRepository } from '../database/BotRepository.ts';
import type { GroupRepository, GroupSettings } from '../database/GroupRepository.ts';
import type { GroupService } from '../services/GroupService.ts';
import { MessageService } from '../services/MessageService.ts';
import type { PermissionService } from '../services/PermissionService.ts';
import type { SpamGuard } from '../services/SpamGuard.ts';
import type { WarningService } from '../services/WarningService.ts';
import { isGroupJid, userNumber } from '../utils/jid.ts';
import type { Logger } from '../utils/logger.ts';
import { truncate } from '../utils/text.ts';

const LINK_PATTERN =
  /(https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/|t\.me\/|discord\.gg\/)/i;
const MASS_MENTION_THRESHOLD = 5;

/** Retire accents, casse et ponctuation pour comparer les mots interdits. */
const normalizeWord = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

interface MessageListenerDependencies {
  registry: CommandRegistry;
  permissions: PermissionService;
  groups: GroupService;
  groupRepo: GroupRepository;
  botRepo: BotRepository;
  activity: ActivityRepository;
  warnings: WarningService;
  spam: SpamGuard;
  logger: Logger;
  getSocket: () => WASocket;
}

/** Traite les messages entrants : ignore le bruit, applique la modération, route les commandes. */
export class MessageListener {
  constructor(private readonly dependencies: MessageListenerDependencies) {}

  register(socket: WASocket): void {
    socket.ev.on('messages.upsert', (event) => {
      if (event.type !== 'notify') return;
      void this.handleBatch(event.messages);
    });
  }

  private async handleBatch(messages: WAMessage[]): Promise<void> {
    for (const message of messages) {
      try {
        await this.handleMessage(message);
      } catch (error) {
        this.dependencies.logger.error({ error, messageId: message.key.id }, 'Message not handled');
      }
    }
  }

  private async handleMessage(message: WAMessage): Promise<void> {
    const key = message.key;
    const chatJid = key.remoteJid;
    if (!chatJid || key.fromMe) return;
    if (chatJid.endsWith('@newsletter')) return;

    if (chatJid === 'status@broadcast') {
      await this.handleStatus(message);
      return;
    }
    if (!message.message) return;

    const text = MessageService.extractText(message).trim();
    const mediaKind = MessageService.mediaKind(message);
    const hasMedia = mediaKind !== null;
    // Un sticker ou un média sans légende n'a pas de texte : on ne le jette
    // plus, la modération et les commandes « reply » en ont besoin.
    if (!text && !hasMedia) return;

    const senderJid = MessageService.resolveSenderJid(key);
    const isGroup = Boolean(isGroupJid(chatJid));
    const pushName = message.pushName?.trim() || undefined;
    const settings = this.dependencies.botRepo.get();
    const isCommand = text.startsWith(settings.prefix);
    const mentions = MessageService.mentions(message);

    if (isGroup) {
      const group = await this.dependencies.groupRepo.settings(chatJid);
      await this.dependencies.activity.markActive(chatJid, senderJid);
      const exempt =
        this.dependencies.permissions.isOwner(senderJid) ||
        (await this.dependencies.groups.isAdmin(chatJid, senderJid));

      const blocked = await this.applyModeration(message, chatJid, senderJid, {
        text,
        mediaKind,
        mentions,
        group,
        isCommand,
        exempt,
      });
      if (blocked) return;

      if (group.autoreact) {
        await this.dependencies
          .getSocket()
          .sendMessage(chatJid, { react: { text: group.autoreact, key } })
          .catch((error) => this.dependencies.logger.debug({ error }, 'Auto-reaction failed'));
      }
    }

    if (isCommand && !isGroup) {
      // Même en privé, l'IA et les commandes répondent normalement.
    }

    if (isCommand && (settings.autotyping || settings.autorecord)) {
      await this.dependencies
        .getSocket()
        .sendPresenceUpdate(settings.autorecord ? 'recording' : 'composing', chatJid)
        .catch(() => undefined);
    }

    const parsed: ParsedMessage = {
      message,
      key,
      chatJid,
      senderJid,
      pushName,
      isGroup,
      text,
      mentions,
      hasMedia,
      mediaKind,
      isSticker: mediaKind === 'sticker',
    };

    await this.dependencies.registry.handle(parsed);
  }

  /** Applique les filtres du groupe ; renvoie vrai si le message a été supprimé. */
  private async applyModeration(
    message: WAMessage,
    chatJid: string,
    senderJid: string,
    input: {
      text: string;
      mediaKind: string | null;
      mentions: string[];
      group: GroupSettings;
      isCommand: boolean;
      exempt: boolean;
    },
  ): Promise<boolean> {
    const { group, exempt, isCommand, text, mediaKind, mentions } = input;
    if (exempt) return false;

    const reasons: string[] = [];
    if (group.antilink && !isCommand && LINK_PATTERN.test(text)) {
      reasons.push('Unauthorised link');
    }
    if (group.antimedia && mediaKind && mediaKind !== 'sticker') {
      reasons.push('Media not allowed');
    }
    if (group.antitag && mentions.length >= MASS_MENTION_THRESHOLD) {
      reasons.push('Mass mention');
    }
    if (group.antibadword && group.badwords.length > 0) {
      const haystack = normalizeWord(text);
      if (group.badwords.some((word) => word && haystack.includes(normalizeWord(word)))) {
        reasons.push('Forbidden word');
      }
    }
    if (group.antispam && this.dependencies.spam.hit(chatJid, senderJid)) {
      reasons.push('Spam');
    }

    if (reasons.length === 0) return false;
    return this.deleteAndWarn(message, chatJid, senderJid, reasons[0]!);
  }

  private async deleteAndWarn(
    message: WAMessage,
    chatJid: string,
    senderJid: string,
    reason: string,
  ): Promise<boolean> {
    const socket = this.dependencies.getSocket();
    if (!(await this.dependencies.groups.isBotAdmin(chatJid))) {
      this.dependencies.logger.warn(
        { chatJid, reason },
        'Rule violated but the bot is not an admin: cannot delete',
      );
      return false;
    }

    try {
      await socket.sendMessage(chatJid, { delete: message.key });
    } catch (error) {
      this.dependencies.logger.warn({ error, chatJid }, 'Deletion failed');
      return false;
    }

    const result = await this.dependencies.warnings.add(chatJid, senderJid, reason);
    const excerpt = truncate(MessageService.extractText(message), 120);
    const label = `@${userNumber(senderJid)}`;

    if (result.kicked) {
      await socket.sendMessage(chatJid, {
        text: `🚪 ${label} was removed after reaching ${result.record.count} warnings.`,
        mentions: [senderJid],
      });
      return true;
    }

    await socket.sendMessage(chatJid, {
      text:
        `🧹 Message deleted for ${label} — *${reason}* — warning ` +
        `*${result.record.count}/${this.dependencies.warnings.limit}*.` +
        (excerpt ? `\n_${excerpt}_` : ''),
      mentions: [senderJid],
    });
    return true;
  }

  /** Lecture et réaction automatiques sur les statuts. */
  private async handleStatus(message: WAMessage): Promise<void> {
    const settings = this.dependencies.botRepo.get();
    if (!settings.autostatusview && !settings.autostatusreact) return;

    const socket = this.dependencies.getSocket();
    if (settings.autostatusview) {
      await socket.readMessages([message.key]).catch((error) => {
        this.dependencies.logger.debug({ error }, 'Status could not be marked as read');
      });
    }
    if (settings.autostatusreact && message.key.participant) {
      await socket
        .sendMessage('status@broadcast', {
          react: { text: settings.autostatusreact, key: message.key },
        })
        .catch((error) => this.dependencies.logger.debug({ error }, 'Status reaction failed'));
    }
  }
}
