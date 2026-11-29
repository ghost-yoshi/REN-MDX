import type { GroupMetadata, WAMessage, WAMessageKey, WASocket } from '@whiskeysockets/baileys';
import type { BotConfig } from '../config';
import type { ActivityRepository } from '../database/ActivityRepository';
import type { BotRepository } from '../database/BotRepository';
import type { BroadcastRepository } from '../database/BroadcastRepository';
import type { GroupRepository } from '../database/GroupRepository';
import type { AiService } from '../services/AiService';
import type { BroadcastService } from '../services/BroadcastService';
import type { CooldownService } from '../services/CooldownService';
import type { GroupService } from '../services/GroupService';
import type { MediaKind, MediaService } from '../services/MediaService';
import type { PermissionService } from '../services/PermissionService';
import type { WarningService } from '../services/WarningService';
import type { Logger } from '../utils/logger';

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
  registry: import('./CommandRegistry').CommandRegistry;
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
