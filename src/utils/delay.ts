/** Attend un nombre de millisecondes donné. */
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, Math.max(0, ms));
    timer.unref?.();
  });

/** Retourne un entier aléatoire entre min et max inclus. */
export const randomBetween = (min: number, max: number): number => {
  const low = Math.ceil(Math.min(min, max));
  const high = Math.floor(Math.max(min, max));
  return low + Math.floor(Math.random() * (high - low + 1));
};
