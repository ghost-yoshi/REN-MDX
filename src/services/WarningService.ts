import type { WASocket } from '@whiskeysockets/baileys';
import type { BotConfig } from '../config.ts';
import type { GroupRepository, WarningRecord } from '../database/GroupRepository.ts';
import type { Logger } from '../utils/logger.ts';
import type { GroupService } from './GroupService.ts';

export interface WarningResult {
  record: WarningRecord;
  kicked: boolean;
}

/** Gère les avertissements et l'expulsion au seuil configuré. */
export class WarningService {
  constructor(
    private readonly getSocket: () => WASocket,
    private readonly repository: GroupRepository,
    private readonly groups: GroupService,
    private readonly config: BotConfig,
    private readonly logger: Logger,
  ) {}

  get limit(): number {
    return this.config.warnings.limit;
  }

  async add(groupJid: string, userJid: string, reason: string): Promise<WarningResult> {
    const record = await this.repository.addWarning(groupJid, userJid, reason);
    let kicked = false;

    if (this.config.warnings.autoKick && record.count >= this.limit) {
      const targetIsAdmin = await this.groups.isAdmin(groupJid, userJid);
      const botIsAdmin = await this.groups.isBotAdmin(groupJid);
      if (!targetIsAdmin && botIsAdmin) {
        try {
          await this.getSocket().groupParticipantsUpdate(groupJid, [userJid], 'remove');
          await this.repository.clearWarnings(groupJid, userJid);
          this.groups.invalidate(groupJid);
          kicked = true;
        } catch (error) {
          this.logger.warn({ error, groupJid, userJid }, 'Expulsion après avertissements impossible');
        }
      }
    }

    return { record, kicked };
  }

  async list(groupJid: string, userJid: string): Promise<WarningRecord | undefined> {
    return this.repository.warningsOf(groupJid, userJid);
  }

  async clear(groupJid: string, userJid: string): Promise<void> {
    await this.repository.clearWarnings(groupJid, userJid);
  }

  async all(groupJid: string): Promise<Record<string, WarningRecord>> {
    return this.repository.allWarnings(groupJid);
  }
}
