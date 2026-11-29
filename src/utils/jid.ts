import { jidNormalizedUser, type GroupParticipant } from '@whiskeysockets/baileys';

/** Normalise un JID WhatsApp (retire l'appareil et les suffixes inutiles). */
export const normalizeJid = (jid: string): string => jidNormalizedUser(jid);

/** Vrai si le JID désigne un groupe. */
export const isGroupJid = (jid?: string): boolean => Boolean(jid?.endsWith('@g.us'));

/** Extrait la partie "utilisateur" d'un JID. */
export const userNumber = (jid?: string): string =>
  (jid ?? '').split('@')[0]?.split(':')[0] ?? '';

/** Vrai si le JID est un identifiant LID (sans numéro de téléphone). */
export const isLidJid = (jid?: string): boolean => Boolean(jid?.endsWith('@lid'));

/** Construit un JID utilisateur à partir d'un numéro ou d'une saisie libre. */
export const toUserJid = (input: string): string | null => {
  const cleaned = input.trim();
  if (cleaned.includes('@')) {
    const normalized = normalizeJid(cleaned);
    return normalized.includes('@') ? normalized : null;
  }
  const digits = cleaned.replace(/\D/g, '');
  return digits.length >= 6 ? `${digits}@s.whatsapp.net` : null;
};

/** Vrai si deux JID désignent la même personne. */
export const isSameUser = (left?: string, right?: string): boolean => {
  if (!left || !right) return false;
  const a = normalizeJid(left);
  const b = normalizeJid(right);
  if (a === b) return true;
  if (isLidJid(a) || isLidJid(b)) return false;
  return userNumber(a) === userNumber(b);
};

/** Affichage lisible d'un JID : +226XXXXXXXX ou identifiant LID. */
export const displayJid = (jid?: string): string => {
  if (!jid) return 'inconnu';
  return isLidJid(jid) ? userNumber(jid) : `+${userNumber(jid)}`;
};

/**
 * Détermine le JID "téléphone" d'un participant de groupe.
 * Les groupes récents peuvent exposer des LID : on privilégie le numéro
 * quand WhatsApp le fournit, sinon on retombe sur le JID du participant.
 */
export const participantPhoneJid = (participant: GroupParticipant): string | null => {
  const withPhone = participant as GroupParticipant & { phoneNumber?: string };
  const phone = withPhone.phoneNumber?.trim();
  if (phone) {
    return phone.includes('@') ? normalizeJid(phone) : `${phone.replace(/\D/g, '')}@s.whatsapp.net`;
  }
  if (participant.id.endsWith('@s.whatsapp.net')) return normalizeJid(participant.id);
  return null;
};

/** Nom affichable d'un participant (nom enregistré, pseudo, sinon numéro). */
export const participantName = (participant: GroupParticipant): string =>
  participant.name?.trim() ||
  participant.notify?.trim() ||
  participant.verifiedName?.trim() ||
  displayJid(participant.id);
