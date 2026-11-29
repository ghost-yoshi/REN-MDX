import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { resolveMember } from '../shared/resolveMember.ts';

export class UnwarnCommand extends Command {
  readonly name = 'unwarn';
  readonly aliases = ['pardonne', 'forgive'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Clear the warnings of a member';
  readonly usage = '.unwarn @member';
  readonly examples = ['.unwarn @22670000000'];

  async execute(context: CommandContext): Promise<void> {
    const target = await resolveMember(context, context.args[0]);
    if (!target) {
      throw new UserError('Mentionnez le membre dont vous voulez effacer les avertissements.');
    }

    const record = await context.warnings.list(context.chatJid, target.phoneJid);
    if (!record || record.count === 0) {
      throw new UserError('Ce membre n’a aucun avertissement.');
    }

    await context.warnings.clear(context.chatJid, target.phoneJid);
    await context.reply(
      `🧹 Les *${record.count}* avertissement(s) de *${target.label}* ont été effacés.`,
      [target.actionJid],
    );
  }
}
