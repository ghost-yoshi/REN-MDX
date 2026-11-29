import type { WASocket } from '@whiskeysockets/baileys';
import type { BotConfig } from '../config.ts';
import type { ActivityRepository } from '../database/ActivityRepository.ts';
import type { BotRepository } from '../database/BotRepository.ts';
import type { BroadcastRepository } from '../database/BroadcastRepository.ts';
import type { GroupRepository } from '../database/GroupRepository.ts';
import type { AiService } from '../services/AiService.ts';
import type { BroadcastService } from '../services/BroadcastService.ts';
import type { CooldownService } from '../services/CooldownService.ts';
import type { GroupService } from '../services/GroupService.ts';
import type { MediaService } from '../services/MediaService.ts';
import type { PermissionService } from '../services/PermissionService.ts';
import type { WarningService } from '../services/WarningService.ts';
import type { Logger } from '../utils/logger.ts';
import { formatDuration, splitArguments } from '../utils/text.ts';
import type { Command } from './Command.ts';
import { UserError } from './UserError.ts';
import type { CommandContext, ParsedMessage } from './types.ts';

export interface RegistryDependencies {
  config: BotConfig;
  logger: Logger;
  socket: () => WASocket;
  groups: GroupService;
  permissions: PermissionService;
  warnings: WarningService;
  broadcast: BroadcastService;
  cooldowns: CooldownService;
  groupRepo: GroupRepository;
  botRepo: BotRepository;
  activityRepo: ActivityRepository;
  broadcastRepo: BroadcastRepository;
  media: MediaService;
  ai: AiService;
}

/** Enregistre les commandes et distribue les messages entrants. */
export class CommandRegistry {
  private readonly byName = new Map<string, Command>();
  private readonly ordered: Command[] = [];

  constructor(private readonly dependencies: RegistryDependencies) {}

  get size(): number {
    return this.ordered.length;
  }

  /** Préfixe courant (modifiable à chaud avec .setprefix). */
  get prefix(): string {
    return this.dependencies.botRepo.get().prefix || this.dependencies.config.prefix;
  }

  all(): readonly Command[] {
    return [...this.ordered].sort((left, right) => left.name.localeCompare(right.name, 'en'));
  }

  find(name: string): Command | undefined {
    return this.byName.get(name.toLowerCase());
  }

  register(command: Command): void {
    const names = [command.name, ...command.aliases].map((name) => name.toLowerCase());
    for (const name of names) {
      if (this.byName.has(name)) {
        throw new Error(`Command « ${name} » is already registered.`);
      }
    }
    for (const name of names) this.byName.set(name, command);
    this.ordered.push(command);
    this.dependencies.logger.debug({ command: command.name }, 'Command registered');
  }

  /** Traite un message déjà normalisé. Ignore tout sans préfixe valide. */
  async handle(parsed: ParsedMessage): Promise<void> {
    const { config, logger } = this.dependencies;
    const prefix = this.prefix;
    const body = parsed.text.trim();
    if (!prefix || !body.startsWith(prefix)) return;

    const withoutPrefix = body.slice(prefix.length).trim();
    if (!withoutPrefix) return;

    const match = withoutPrefix.match(/^([^\s]+)(?:\s+([\s\S]*))?$/);
    if (!match?.[1]) return;

    const name = match[1].toLowerCase();
    const command = this.byName.get(name);
    if (!command) return;

    const isOwner = this.dependencies.permissions.isOwner(parsed.senderJid);
    // Mode privé : seuls le propriétaire et les sudos déclenchent des commandes.
    if (this.dependencies.botRepo.get().mode === 'private' && !isOwner) return;

    const rawArgs = (match[2] ?? '').trim();
    const reply = (text: string, mentions: string[] = []): Promise<unknown> =>
      this.dependencies.socket().sendMessage(
        parsed.chatJid,
        { text, mentions },
        { quoted: parsed.message },
      );

    const reject = async (reason: string): Promise<void> => {
      await reply(reason).catch((error) => {
        logger.debug({ error }, 'Refusal reply not sent');
      });
    };

    if (command.scope === 'group' && !parsed.isGroup) {
      await reject('This command only works inside a group.');
      return;
    }
    if (command.scope === 'private' && parsed.isGroup) {
      await reject('This command only works in a private chat.');
      return;
    }
    if (command.ownerOnly && !isOwner) {
      await reject('This command is restricted to the bot owner.');
      return;
    }
    if (command.groupAdminOnly) {
      if (!parsed.isGroup) {
        await reject('This command only works inside a group.');
        return;
      }
      const isAdmin = await this.dependencies.permissions.isGroupAdminOrOwner(
        parsed.chatJid,
        parsed.senderJid,
      );
      if (!isAdmin) {
        await reject('This command is restricted to group admins.');
        return;
      }
    }
    if (command.botAdminRequired && parsed.isGroup) {
      const botIsAdmin = await this.dependencies.groups.isBotAdmin(parsed.chatJid);
      if (!botIsAdmin) {
        await reject('I need to be a group admin for this action. Promote me, then try again.');
        return;
      }
    }

    const cooldownMs = command.cooldownMs ?? config.commandCooldownMs;
    const cooldownKey = `${command.name}:${parsed.senderJid}`;
    if (!isOwner) {
      const remaining = this.dependencies.cooldowns.remaining(cooldownKey, cooldownMs);
      if (remaining > 0) {
        await reject(`Wait ${formatDuration(remaining)} before using this command again.`);
        return;
      }
      this.dependencies.cooldowns.touch(cooldownKey);
    }

    const context: CommandContext = {
      ...parsed,
      sock: this.dependencies.socket(),
      config,
      logger: logger.child({ command: command.name }),
      prefix,
      commandName: command.name,
      args: splitArguments(rawArgs),
      rawArgs,
      registry: this,
      groups: this.dependencies.groups,
      permissions: this.dependencies.permissions,
      warnings: this.dependencies.warnings,
      broadcast: this.dependencies.broadcast,
      cooldowns: this.dependencies.cooldowns,
      groupRepo: this.dependencies.groupRepo,
      botRepo: this.dependencies.botRepo,
      activityRepo: this.dependencies.activityRepo,
      broadcastRepo: this.dependencies.broadcastRepo,
      media: this.dependencies.media,
      ai: this.dependencies.ai,
      reply,
      replyDocument: (document: Buffer, fileName: string, caption = '') =>
        this.dependencies.socket().sendMessage(
          parsed.chatJid,
          { document, fileName, mimetype: 'text/csv', caption },
          { quoted: parsed.message },
        ),
      replyImage: (image: Buffer, caption = '') =>
        this.dependencies.socket().sendMessage(
          parsed.chatJid,
          { image, caption },
          { quoted: parsed.message },
        ),
    };

    try {
      await command.execute(context);
    } catch (error) {
      if (error instanceof UserError) {
        await reject(`⚠️ ${error.message}`);
        return;
      }
      logger.error(
        { error, command: command.name, chat: parsed.chatJid, sender: parsed.senderJid },
        'Command failed',
      );
      await reject('⚠️ An internal error occurred. Check the bot logs.');
    }
  }
}
