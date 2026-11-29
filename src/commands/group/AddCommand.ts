import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { displayJid, toUserJid } from '../../utils/jid.ts';

const MAX_PER_CALL = 5;

function statusLabel(status: string): string {
  switch (status) {
    case '200':
      return '✅ ajouté';
    case '403':
      return '❌ ajout refusé (confidentialité)';
    case '408':
      return '❌ aucun compte WhatsApp';
    case '409':
      return '⚠️ déjà membre';
    default:
      return `⚠️ échec (code ${status})`;
  }
}

export class AddCommand extends Command {
  readonly name = 'add';
  readonly aliases = ['invite', 'ajouter'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  override readonly botAdminRequired = true;
  readonly description = 'Add one or more numbers to the group';
  readonly usage = '.add 22670000000 [22670000001 ...]';
  readonly examples = ['.add 22670000000', '.add 22670000000, 22670000001'];

  async execute(context: CommandContext): Promise<void> {
    const parts = context.rawArgs
      .split(/[\s,;]+/)
      .map((part) => part.trim())
      .filter(Boolean);

    if (parts.length === 0) {
      throw new UserError(`Give at least one number: *${context.prefix}add 22670000000*.`);
    }
    if (parts.length > MAX_PER_CALL) {
      throw new UserError(`Ajoutez au maximum ${MAX_PER_CALL} numéros par commande.`);
    }

    const jids = [...new Set(parts.map(toUserJid).filter((jid): jid is string => Boolean(jid)))];
    if (jids.length === 0) {
      throw new UserError('Aucun numéro valide détecté. Utilisez le format international sans le +.');
    }

    const results = await context.sock.groupParticipantsUpdate(context.chatJid, jids, 'add');
    context.groups.invalidate(context.chatJid);

    const lines = ['👥 *Résultat de l’ajout*', ''];
    for (const result of results) {
      lines.push(`• ${displayJid(result.jid)} — ${statusLabel(result.status)}`);
    }
    await context.reply(lines.join('\n'));
  }
}
