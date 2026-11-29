import type { GroupMetadata, WAMessage, WAMessageKey, WASocket } from '@whiskeysockets/baileys';
import type { BotConfig } from '../config.ts';
import type { ActivityRepository } from '../database/ActivityRepository.ts';
import type { BotRepository } from '../database/BotRepository.ts';
import type { BroadcastRepository } from '../database/BroadcastRepository.ts';
import type { GroupRepository } from '../database/GroupRepository.ts';
import type { AiService } from '../services/AiService.ts';
import type { BroadcastService } from '../services/BroadcastService.ts';
import type { CooldownService } from '../services/CooldownService.ts';
import type { GroupService } from '../services/GroupService.ts';
import type { MediaKind, MediaService } from '../services/MediaService.ts';
import type { PermissionService } from '../services/PermissionService.ts';
import type { WarningService } from '../services/WarningService.ts';
import type { Logger } from '../utils/logger.ts';

/** Message entrant déjà décodé et normalisé. */
export interface ParsedMessage {
  message: WAMessage;
  key: WAMessageKey;
  chatJid: string;
  senderJid: string;
  pushName?: string;
  isGroup: boolean;
  text: string;
  mentions: string[];
  /** Vrai si le message porte une image, une vidéo, un audio, un document ou un sticker. */
  hasMedia: boolean;
  mediaKind: MediaKind | null;
  isSticker: boolean;
  groupMetadata?: GroupMetadata;
}

/** Dépendances partagées par toutes les commandes. */
export interface CommandContext extends ParsedMessage {
  sock: WASocket;
  config: BotConfig;
  logger: Logger;
  prefix: string;
  commandName: string;
  args: string[];
  rawArgs: string;
  registry: import('./CommandRegistry.ts').CommandRegistry;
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
  reply(text: string, mentions?: string[]): Promise<unknown>;
  replyDocument(document: Buffer, fileName: string, caption?: string): Promise<unknown>;
  replyImage(image: Buffer, caption?: string): Promise<unknown>;
}
