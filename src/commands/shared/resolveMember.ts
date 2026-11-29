import type { GroupParticipant } from '@whiskeysockets/baileys';
import type { CommandContext } from '../../core/types.ts';
import { MessageService } from '../../services/MessageService.ts';
import {
  displayJid,
  normalizeJid,
  participantName,
  participantPhoneJid,
  toUserJid,
} from '../../utils/jid.ts';

export interface ResolvedMember {
  /** JID à utiliser pour les actions de groupe (peut être un LID). */
  actionJid: string;
  /** JID téléphone si disponible. */
  phoneJid: string;
  label: string;
  participant?: GroupParticipant;
}

/** Cible : mention, message cité, puis argument texte. */
export async function resolveMember(
  context: CommandContext,
  input?: string,
): Promise<ResolvedMember | null> {
  const quoted = MessageService.contextInfo(context.message)?.participant;
  const raw = context.mentions[0] ?? quoted ?? input?.trim();
  if (!raw) return null;

  const participant = await context.groups.findParticipant(context.chatJid, raw);
  const phoneJid = participant ? participantPhoneJid(participant) : toUserJid(raw);

  // Ni membre connu du groupe, ni numéro/JID exploitable : cible invalide.
  if (!participant && !phoneJid) return null;

  const actionJid = participant ? normalizeJid(participant.id) : phoneJid!;
  return {
    actionJid,
    phoneJid: phoneJid ?? actionJid,
    label: participant ? participantName(participant) : displayJid(actionJid),
    participant,
  };
}

/** Vrai si le JID ciblé est le bot lui-même. */
export function isBot(context: CommandContext, jid: string): boolean {
  const botJid = context.sock.user?.id;
  const botLid = (context.sock.user as { lid?: string } | undefined)?.lid;
  return Boolean(
    (botJid && normalizeJid(botJid) === normalizeJid(jid)) ||
      (botLid && normalizeJid(botLid) === normalizeJid(jid)),
  );
}
