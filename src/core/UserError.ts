/** Erreur dont le message est destiné à l'utilisateur final. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserError';
  }
}
