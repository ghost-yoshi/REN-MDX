import type { JsonStore } from './JsonStore.ts';

export interface WarningRecord {
  count: number;
  reasons: string[];
  updatedAt: number;
}

export interface GroupSettings {
  antilink: boolean;
  antispam: boolean;
  antimedia: boolean;
  antitag: boolean;
  antipromote: boolean;
  antidemote: boolean;
  /** Filtre des mots interdits. */
  antibadword: boolean;
  /** Mots interdits (comparaison insensible à la casse et aux accents). */
  badwords: string[];
  /** Réaction automatique sur chaque message du groupe ; null = désactivé. */
  autoreact: string | null;
  welcome: {
    enabled: boolean;
    message: string;
  };
  goodbye: {
    enabled: boolean;
    message: string;
  };
  warnings: Record<string, WarningRecord>;
}

interface GroupDatabase {
  groups: Record<string, GroupSettings>;
}

export const DEFAULT_WELCOME =
  '👋 Welcome {utilisateur} to *{groupe}*!\nWe are now *{membres}* members.';
export const DEFAULT_GOODBYE =
  '👋 {utilisateur} left *{groupe}*. We are now *{membres}* members.';

/** Accès persistant aux réglages par groupe et aux avertissements. */
export class GroupRepository {
  constructor(
    private readonly store: JsonStore<GroupDatabase>,
    private readonly antilinkDefault: boolean,
  ) {}

  private createDefaults(): GroupSettings {
    return {
      antilink: this.antilinkDefault,
      antispam: false,
      antimedia: false,
      antitag: false,
      antipromote: false,
      antidemote: false,
      antibadword: false,
      badwords: [],
      autoreact: null,
      welcome: { enabled: false, message: DEFAULT_WELCOME },
      goodbye: { enabled: false, message: DEFAULT_GOODBYE },
      warnings: {},
    };
  }

  async settings(groupJid: string): Promise<GroupSettings> {
    const { groups } = await this.store.read();
    return this.merge(groups[groupJid]);
  }

  async update(
    groupJid: string,
    mutate: (settings: GroupSettings) => void,
  ): Promise<GroupSettings> {
    let updated = this.createDefaults();
    await this.store.update((database) => {
      const merged = this.merge(database.groups[groupJid]);
      mutate(merged);
      database.groups[groupJid] = merged;
      updated = merged;
    });
    return updated;
  }

  async addWarning(groupJid: string, userJid: string, reason: string): Promise<WarningRecord> {
    let record: WarningRecord = { count: 0, reasons: [], updatedAt: Date.now() };
    await this.update(groupJid, (settings) => {
      const existing = settings.warnings[userJid];
      record = {
        count: (existing?.count ?? 0) + 1,
        reasons: [...(existing?.reasons ?? []), reason].slice(-10),
        updatedAt: Date.now(),
      };
      settings.warnings[userJid] = record;
    });
    return record;
  }

  async clearWarnings(groupJid: string, userJid: string): Promise<void> {
    await this.update(groupJid, (settings) => {
      delete settings.warnings[userJid];
    });
  }

  async warningsOf(groupJid: string, userJid: string): Promise<WarningRecord | undefined> {
    const settings = await this.settings(groupJid);
    return settings.warnings[userJid];
  }

  async allWarnings(groupJid: string): Promise<Record<string, WarningRecord>> {
    const settings = await this.settings(groupJid);
    return settings.warnings;
  }

  private merge(stored?: GroupSettings): GroupSettings {
    const defaults = this.createDefaults();
    if (!stored) return defaults;
    return {
      ...defaults,
      ...stored,
      badwords: Array.isArray(stored.badwords) ? [...stored.badwords] : [],
      autoreact: stored.autoreact?.trim() || null,
      welcome: { ...defaults.welcome, ...stored.welcome },
      goodbye: { ...defaults.goodbye, ...stored.goodbye },
      warnings: { ...stored.warnings },
    };
  }
}
