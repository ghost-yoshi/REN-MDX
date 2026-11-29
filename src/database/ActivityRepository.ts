import type { JsonStore } from './JsonStore.ts';

interface ActivityDatabase {
  /** groupJid -> userJid -> dernier message (ms). */
  lastSeen: Record<string, Record<string, number>>;
}

/**
 * Suit la dernière activité connue de chaque membre d'un groupe.
 * Les données ne concernent que la période depuis le démarrage du bot.
 */
export class ActivityRepository {
  constructor(private readonly store: JsonStore<ActivityDatabase>) {}

  async markActive(groupJid: string, userJid: string, at = Date.now()): Promise<void> {
    await this.store.update((database) => {
      const group = (database.lastSeen[groupJid] ??= {});
      const previous = group[userJid] ?? 0;
      if (at > previous) group[userJid] = at;
    });
  }

  async snapshot(groupJid: string): Promise<Record<string, number>> {
    const database = await this.store.read();
    return { ...(database.lastSeen[groupJid] ?? {}) };
  }
}
