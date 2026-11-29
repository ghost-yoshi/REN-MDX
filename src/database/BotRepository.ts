import type { BotConfig } from '../config.ts';
import type { JsonStore } from './JsonStore.ts';

export type BotMode = 'public' | 'private';

export interface BotSettings {
  /** Préfixe courant, modifiable à chaud par le propriétaire. */
  prefix: string;
  /** public : tout le monde ; private : propriétaires et sudos uniquement. */
  mode: BotMode;
  /** Numéros supplémentaires autorisés aux commandes propriétaire. */
  sudo: string[];
  /** Surnom affiché dans le menu. */
  botName: string;
  /** Présence automatique avant chaque réponse. */
  autotyping: boolean;
  autorecord: boolean;
  /** Lecture et réaction automatiques aux statuts. */
  autostatusview: boolean;
  autostatusreact: string | null;
}

interface BotDatabase {
  settings: BotSettings;
}

const sanitizeNumbers = (values: unknown): string[] => {
  if (!Array.isArray(values)) return [];
  return [
    ...new Set(
      values
        .map((value) => String(value).replace(/\D/g, ''))
        .filter((value) => value.length >= 6),
    ),
  ];
};

/**
 * Réglages globaux du bot, modifiables à chaud.
 * Le cache mémoire permet un accès synchrone (vérification des permissions,
 * préfixe) sans bloquer le routage des messages.
 */
export class BotRepository {
  private cache?: BotSettings;

  constructor(
    private readonly store: JsonStore<BotDatabase>,
    private readonly config: BotConfig,
  ) {}

  private createDefaults(): BotSettings {
    return {
      prefix: this.config.prefix,
      mode: 'public',
      sudo: [],
      botName: this.config.botName,
      autotyping: false,
      autorecord: false,
      autostatusview: false,
      autostatusreact: null,
    };
  }

  /** Charge les réglages en mémoire ; à appeler une fois au démarrage. */
  async load(): Promise<BotSettings> {
    const database = await this.store.read();
    this.cache = this.merge(database.settings);
    return this.cache;
  }

  /** Accès synchrone aux réglages courants (valeurs par défaut si non chargé). */
  get(): BotSettings {
    return this.cache ?? this.createDefaults();
  }

  get prefix(): string {
    return this.get().prefix;
  }

  async update(mutate: (settings: BotSettings) => void): Promise<BotSettings> {
    let updated: BotSettings;
    const current = this.get();
    // On applique la mutation sur une copie pour garder un cache cohérent.
    const draft: BotSettings = { ...current, sudo: [...current.sudo] };
    await this.store.update((database) => {
      const merged = this.merge(database.settings);
      mutate(merged);
      merged.prefix = merged.prefix.trim() || '.';
      merged.sudo = sanitizeNumbers(merged.sudo);
      merged.botName = merged.botName.trim() || this.config.botName;
      database.settings = merged;
      updated = merged;
    });
    this.cache = updated!;
    return this.cache;
  }

  isSudo(jid?: string): boolean {
    if (!jid) return false;
    const number = jid.split('@')[0]?.split(':')[0] ?? '';
    return this.get().sudo.includes(number);
  }

  private merge(stored?: Partial<BotSettings>): BotSettings {
    const defaults = this.createDefaults();
    if (!stored) return defaults;
    return {
      ...defaults,
      ...stored,
      prefix: stored.prefix?.trim() || defaults.prefix,
      mode: stored.mode === 'private' ? 'private' : 'public',
      sudo: sanitizeNumbers(stored.sudo),
      botName: stored.botName?.trim() || defaults.botName,
      autostatusreact: stored.autostatusreact?.trim() || null,
    };
  }
}
