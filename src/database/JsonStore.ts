import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Logger } from '../utils/logger.ts';

/**
 * Petit stockage JSON persistant, atomique et sérialisé.
 * Suffisant pour la configuration des groupes, les avertissements et
 * l'historique des diffusions, sans dépendance à une base externe.
 */
export class JsonStore<T extends object> {
  private data?: T;
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly createDefaults: () => T,
    private readonly logger: Logger,
  ) {}

  async read(): Promise<T> {
    if (this.data) return this.data;
    await mkdir(dirname(this.filePath), { recursive: true });
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<T>;
      this.data = Object.assign(this.createDefaults(), parsed);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        const backup = `${this.filePath}.corrompu-${Date.now()}`;
        this.logger.warn({ error, backup }, 'Fichier de données illisible, sauvegarde puis réinitialisation');
        await rename(this.filePath, backup).catch(() => undefined);
      }
      this.data = this.createDefaults();
      await this.persist();
    }
    return this.data;
  }

  async update(mutator: (data: T) => void): Promise<T> {
    const data = await this.read();
    mutator(data);
    await this.persist();
    return data;
  }

  private persist(): Promise<void> {
    // On repart toujours d'une chaîne saine, même si l'écriture précédente a échoué.
    this.writing = this.writing.catch(() => undefined).then(async () => {
      if (!this.data) return;
      const temporary = `${this.filePath}.tmp`;
      await writeFile(temporary, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8');
      await rename(temporary, this.filePath);
    });
    this.writing = this.writing.catch((error: unknown) => {
      this.logger.error({ error, file: this.filePath }, 'Écriture des données impossible');
    });
    return this.writing;
  }
}
