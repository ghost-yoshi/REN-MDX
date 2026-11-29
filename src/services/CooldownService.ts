/** Limite la fréquence d'exécution des commandes par utilisateur. */
export class CooldownService {
  private readonly lastUse = new Map<string, number>();

  /** Millisecondes restantes avant de pouvoir réutiliser la clé. */
  remaining(key: string, windowMs: number): number {
    const last = this.lastUse.get(key);
    if (!last) return 0;
    return Math.max(0, last + windowMs - Date.now());
  }

  touch(key: string): void {
    this.lastUse.set(key, Date.now());
  }

  /** Nettoie les entrées anciennes pour éviter une croissance infinie. */
  purge(maxAgeMs = 60 * 60 * 1000): void {
    const threshold = Date.now() - maxAgeMs;
    for (const [key, timestamp] of this.lastUse) {
      if (timestamp < threshold) this.lastUse.delete(key);
    }
  }
}
