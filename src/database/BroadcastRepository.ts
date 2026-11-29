import type { JsonStore } from './JsonStore.ts';

export interface BroadcastRecipient {
  jid: string;
  name?: string;
}

export type BroadcastStatus = 'draft' | 'running' | 'done' | 'cancelled' | 'failed';

export interface BroadcastStats {
  sent: number;
  failed: number;
  skipped: number;
  total: number;
}

export interface BroadcastDraft {
  id: string;
  chatJid: string;
  chatName: string;
  authorJid: string;
  text: string;
  personalized: boolean;
  /** Diffusion de test : uniquement vers l'auteur. */
  testOnly?: boolean;
  recipients: BroadcastRecipient[];
  stats: BroadcastStats;
  status: BroadcastStatus;
  createdAt: number;
  expiresAt: number;
  startedAt?: number;
  finishedAt?: number;
  failures?: string[];
}

interface BroadcastDatabase {
  drafts: Record<string, BroadcastDraft>;
  history: BroadcastDraft[];
}

const HISTORY_LIMIT = 50;

/** Brouillons et historique des diffusions. */
export class BroadcastRepository {
  constructor(private readonly store: JsonStore<BroadcastDatabase>) {}

  async create(draft: BroadcastDraft): Promise<BroadcastDraft> {
    await this.store.update((database) => {
      database.drafts[draft.id] = draft;
    });
    return draft;
  }

  async get(id: string): Promise<BroadcastDraft | undefined> {
    const database = await this.store.read();
    return database.drafts[id];
  }

  async save(draft: BroadcastDraft): Promise<void> {
    await this.store.update((database) => {
      database.drafts[draft.id] = draft;
    });
  }

  async archive(draft: BroadcastDraft): Promise<void> {
    await this.store.update((database) => {
      database.history = [draft, ...database.history].slice(0, HISTORY_LIMIT);
      if (draft.status !== 'draft' && draft.status !== 'running') {
        delete database.drafts[draft.id];
      }
    });
  }

  async listByAuthor(authorJid: string): Promise<BroadcastDraft[]> {
    const database = await this.store.read();
    return Object.values(database.drafts).filter((draft) => draft.authorJid === authorJid);
  }

  async lastForChat(chatJid: string): Promise<BroadcastDraft | undefined> {
    const database = await this.store.read();
    const drafts = Object.values(database.drafts)
      .filter((draft) => draft.chatJid === chatJid)
      .sort((left, right) => right.createdAt - left.createdAt);
    return drafts[0];
  }

  /** Marque comme échouées les diffusions interrompues par un redémarrage. */
  async resetStale(): Promise<void> {
    const now = Date.now();
    await this.store.update((database) => {
      for (const [id, draft] of Object.entries(database.drafts)) {
        if (draft.status !== 'running') continue;
        draft.status = 'failed';
        draft.finishedAt = now;
        database.history = [draft, ...database.history].slice(0, HISTORY_LIMIT);
        delete database.drafts[id];
      }
    });
  }

  /** Supprime les brouillons expirés et trop anciens. */
  async prune(): Promise<void> {
    const now = Date.now();
    await this.store.update((database) => {
      for (const [id, draft] of Object.entries(database.drafts)) {
        const expired = draft.expiresAt < now && draft.status === 'draft';
        const stale = draft.createdAt < now - 24 * 60 * 60 * 1000 && draft.status !== 'running';
        if (expired || stale) delete database.drafts[id];
      }
    });
  }
}
