import type { CommandContext } from './types.ts';

export type CommandCategory = 'general' | 'group' | 'owner' | 'tools' | 'ai';
export type CommandScope = 'any' | 'group' | 'private';

/**
 * Contrat commun à toutes les commandes.
 * Chaque commande est une classe autonome, enregistrée dans le registre.
 */
export abstract class Command {
  /** Nom principal, sans préfixe. */
  abstract readonly name: string;
  /** Noms alternatifs acceptés. */
  readonly aliases: readonly string[] = [];
  readonly category: CommandCategory = 'general';
  /** Contexte dans lequel la commande est utilisable. */
  readonly scope: CommandScope = 'any';
  readonly description: string = '';
  readonly usage: string = '';
  readonly examples: readonly string[] = [];
  /** Réservée aux administrateurs du groupe courant. */
  readonly groupAdminOnly: boolean = false;
  /** Réservée au propriétaire du bot. */
  readonly ownerOnly: boolean = false;
  /** Le bot doit être administrateur du groupe pour agir. */
  readonly botAdminRequired: boolean = false;
  /** Délai anti-spam spécifique (millisecondes). */
  readonly cooldownMs?: number;

  abstract execute(context: CommandContext): Promise<void>;
}
