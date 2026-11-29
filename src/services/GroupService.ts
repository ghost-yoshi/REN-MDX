import type { GroupMetadata, GroupParticipant, WASocket } from '@whiskeysockets/baileys';
import {
  isSameUser,
  normalizeJid,
  participantName,
  participantPhoneJid,
  userNumber,
} from '../utils/jid.ts';
import type { Logger } from '../utils/logger.ts';

export interface GroupTarget {
  jid: string;
  name: string;
  isAdmin: boolean;
}

/** Accès centralisé aux groupes, avec cache court des métadonnées. */
export class GroupService {
  private readonly cache = new Map<string, { at: number; metadata: GroupMetadata }>();

  constructor(
    private readonly getSocket: () => WASocket,
    private readonly logger: Logger,
    private readonly ttlMs = 20_000,
  ) {}

  async metadata(groupJid: string, force = false): Promise<GroupMetadata> {
    const cached = this.cache.get(groupJid);
    if (!force && cached && Date.now() - cached.at < this.ttlMs) {
      return cached.metadata;
    }
    const metadata = await this.getSocket().groupMetadata(groupJid);
    this.cache.set(groupJid, { at: Date.now(), metadata });
    return metadata;
  }

  invalidate(groupJid: string): void {
    this.cache.delete(groupJid);
  }

  async isAdmin(groupJid: string, userJid: string): Promise<boolean> {
    try {
      const metadata = await this.metadata(groupJid);
      return metadata.participants.some(
        (participant) =>
          this.isParticipantAdmin(participant) && this.matchesParticipant(participant, userJid),
      );
    } catch (error) {
      this.logger.debug({ error, groupJid }, 'Vérification administrateur impossible');
      return false;
    }
  }

  async isBotAdmin(groupJid: string): Promise<boolean> {
    try {
      const metadata = await this.metadata(groupJid);
      const socket = this.getSocket();
      const botJids = [socket.user?.id, (socket.user as { lid?: string } | undefined)?.lid].filter(
        (jid): jid is string => Boolean(jid),
      );
      return metadata.participants.some(
        (participant) =>
          this.isParticipantAdmin(participant) &&
          botJids.some((botJid) => this.matchesParticipant(participant, botJid)),
      );
    } catch (error) {
      this.logger.debug({ error, groupJid }, 'Vérification administrateur du bot impossible');
      return false;
    }
  }

  /**
   * Liste des membres joignables en message privé.
   * Les identifiants LID sans numéro de téléphone sont ignorés, ainsi que
   * le bot lui-même et les doublons.
   */
  async dmTargets(groupJid: string): Promise<GroupTarget[]> {
    const metadata = await this.metadata(groupJid, true);
    const socket = this.getSocket();
    const botJids = [socket.user?.id, (socket.user as { lid?: string } | undefined)?.lid].filter(
      (jid): jid is string => Boolean(jid),
    );
    const seen = new Set<string>();
    const targets: GroupTarget[] = [];

    for (const participant of metadata.participants) {
      const jid = participantPhoneJid(participant);
      if (!jid) {
        this.logger.debug(
          { groupJid, participant: participant.id },
          'Participant sans numéro joignable, ignoré',
        );
        continue;
      }
      const number = userNumber(jid);
      if (!number || number === '0' || seen.has(number)) continue;
      if (botJids.some((botJid) => isSameUser(botJid, jid) || isSameUser(botJid, participant.id))) {
        continue;
      }
      seen.add(number);
      targets.push({
        jid,
        name: participantName(participant),
        isAdmin: this.isParticipantAdmin(participant),
      });
    }
    return targets;
  }

  async findParticipant(groupJid: string, input: string): Promise<GroupParticipant | undefined> {
    const metadata = await this.metadata(groupJid, true);
    const wanted = input.trim();
    if (!wanted) return undefined;
    const normalized = wanted.includes('@') ? normalizeJid(wanted) : null;
    const digits = wanted.replace(/\D/g, '');
    return metadata.participants.find((participant) => {
      if (normalized && normalizeJid(participant.id) === normalized) return true;
      if (digits && userNumber(participant.id) === digits) return true;
      const phone = participant.phoneNumber;
      return Boolean(phone && digits && phone.replace(/\D/g, '') === digits);
    });
  }

  private isParticipantAdmin(participant: GroupParticipant): boolean {
    return (
      participant.admin === 'admin' ||
      participant.admin === 'superadmin' ||
      participant.isAdmin === true ||
      participant.isSuperAdmin === true
    );
  }

  private matchesParticipant(participant: GroupParticipant, jid: string): boolean {
    if (isSameUser(participant.id, jid)) return true;
    if (participant.phoneNumber && isSameUser(participant.phoneNumber, jid)) return true;
    return userNumber(participant.id) === userNumber(jid);
  }
}
