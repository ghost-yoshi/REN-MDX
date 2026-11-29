/** Détection de spam en mémoire : fenêtre glissante par membre et par groupe. */
export class SpamGuard {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly windowMs: number,
    private readonly threshold: number,
  ) {}

  /** Enregistre un message et indique si le membre dépasse le seuil. */
  hit(groupJid: string, userJid: string, at = Date.now()): boolean {
    const key = `${groupJid}:${userJid}`;
    const now = at;
    const recent = (this.hits.get(key) ?? []).filter((time) => now - time < this.windowMs);
    recent.push(now);
    this.hits.set(key, recent);

    if (this.hits.size > 2_000) this.prune(now);
    return recent.length > this.threshold;
  }

  reset(groupJid: string, userJid: string): void {
    this.hits.delete(`${groupJid}:${userJid}`);
  }

  private prune(now: number): void {
    for (const [key, times] of this.hits) {
      if (times.every((time) => now - time > this.windowMs)) this.hits.delete(key);
    }
  }
}
