import type { BotConfig } from '../config.ts';
import type { BotRepository } from '../database/BotRepository.ts';
import { userNumber } from '../utils/jid.ts';
import type { GroupService } from './GroupService.ts';

/** Centralise les règles de permission du bot. */
export class PermissionService {
  constructor(
    private readonly config: BotConfig,
    private readonly groups: GroupService,
    private readonly bot: BotRepository,
  ) {}

  /** Propriétaire déclaré dans OWNERS, ou numéro ajouté via .setsudo. */
  isOwner(jid?: string): boolean {
    if (!jid) return false;
    const number = userNumber(jid);
    return this.config.owners.includes(number) || this.bot.get().sudo.includes(number);
  }

  /** Propriétaire au sens strict (OWNERS uniquement). */
  isHardOwner(jid?: string): boolean {
    return this.config.owners.includes(userNumber(jid));
  }

  /** Propriétaire du bot ou administrateur du groupe ciblé. */
  async isGroupAdminOrOwner(groupJid: string, jid: string): Promise<boolean> {
    if (this.isOwner(jid)) return true;
    return this.groups.isAdmin(groupJid, jid);
  }

  async isGroupAdmin(groupJid: string, jid: string): Promise<boolean> {
    return this.groups.isAdmin(groupJid, jid);
  }
}
