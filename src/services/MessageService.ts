import {
  getContentType,
  normalizeMessageContent,
  type WAMessage,
  type WAMessageKey,
  type proto,
} from '@whiskeysockets/baileys';
import { normalizeJid } from '../utils/jid.ts';
import type { MediaKind } from './MediaService.ts';

const VIEW_ONCE_TYPES = new Set([
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'ephemeralMessage',
]);

/** Helpers de lecture des messages entrants Baileys. */
export class MessageService {
  /** Contenu réel du message, wrappers (vue unique, éphémère) déballés. */
  static content(message: WAMessage | proto.IMessage | undefined): proto.IMessage | undefined {
    const raw = (message as WAMessage | undefined)?.message ?? (message as proto.IMessage | undefined);
    let content = normalizeMessageContent(raw ?? undefined);
    for (let depth = 0; depth < 4 && content; depth += 1) {
      const type = getContentType(content);
      if (!type || !VIEW_ONCE_TYPES.has(type)) break;
      const payload = content[type] as { message?: proto.IMessage } | null | undefined;
      if (!payload?.message) break;
      content = normalizeMessageContent(payload.message);
    }
    return content;
  }

  /** Texte exploitable d'un message, quel que soit son type. */
  static extractText(message: WAMessage): string {
    const content = MessageService.content(message);
    if (!content) return '';
    const type = getContentType(content);
    if (!type) return '';

    const payload = content[type] as Record<string, unknown> | null | undefined;
    switch (type) {
      case 'conversation':
        return typeof content.conversation === 'string' ? content.conversation : '';
      case 'extendedTextMessage':
        return typeof payload?.text === 'string' ? payload.text : '';
      case 'imageMessage':
      case 'videoMessage':
      case 'documentMessage':
      case 'audioMessage':
        return typeof payload?.caption === 'string' ? payload.caption : '';
      case 'buttonsResponseMessage':
        return typeof payload?.selectedButtonId === 'string' ? payload.selectedButtonId : '';
      case 'listResponseMessage':
        return typeof payload?.title === 'string' ? payload.title : '';
      case 'templateButtonReplyMessage':
        return typeof payload?.selectedId === 'string' ? payload.selectedId : '';
      case 'reactionMessage':
        return typeof payload?.text === 'string' ? payload.text : '';
      default:
        return '';
    }
  }

  /** Nature du média porté par le message, s'il y en a un. */
  static mediaKind(message: WAMessage): MediaKind | null {
    const content = MessageService.content(message);
    if (!content) return null;
    const type = getContentType(content);
    switch (type) {
      case 'imageMessage':
        return 'image';
      case 'videoMessage':
        return 'video';
      case 'audioMessage':
        return 'audio';
      case 'documentMessage':
        return 'document';
      case 'stickerMessage':
        return 'sticker';
      case null:
      case undefined:
        return null;
      default:
        return null;
    }
  }

  /** Contenu du message cité (réponse), wrappers déballés. */
  static quoted(message: WAMessage): proto.IMessage | undefined {
    const quoted = MessageService.contextInfo(message)?.quotedMessage;
    return quoted ? MessageService.content(quoted as proto.IMessage) : undefined;
  }

  /** Type MIME d'un média (image/vidéo/audio/document). */
  static mediaMime(message: WAMessage): string | null {
    const content = MessageService.content(message);
    if (!content) return null;
    const type = getContentType(content);
    if (!type) return null;
    const payload = content[type] as { mimetype?: string } | null | undefined;
    return payload?.mimetype ?? null;
  }

  /** JID mentionnés explicitement dans le message. */
  static mentions(message: WAMessage): string[] {
    return MessageService.contextInfo(message)?.mentionedJid?.filter(Boolean) ?? [];
  }

  static contextInfo(message: WAMessage): proto.IContextInfo | undefined {
    const content = MessageService.content(message);
    if (!content) return undefined;
    const type = getContentType(content);
    if (!type) return undefined;
    const payload = content[type] as { contextInfo?: proto.IContextInfo } | null | undefined;
    return payload?.contextInfo;
  }

  /**
   * Détermine l'auteur réel du message.
   * `participantAlt` contient le JID "téléphone" quand le groupe utilise les LID.
   */
  static resolveSenderJid(key: WAMessageKey): string {
    const candidates = [key.participantAlt, key.remoteJidAlt, key.participant, key.remoteJid];
    const phone = candidates.find((jid) => jid?.endsWith('@s.whatsapp.net'));
    const fallback = key.participant ?? key.remoteJid ?? '';
    return normalizeJid(phone ?? fallback);
  }
}
