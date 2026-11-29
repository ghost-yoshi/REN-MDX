import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { isBot, resolveMember } from '../shared/resolveMember.ts';

export class DemoteCommand extends Command {
  readonly name = 'demote';
  readonly aliases = ['unadmin', 'retrograder'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  override readonly botAdminRequired = true;
  readonly description = 'Remove admin rights from a member';
  readonly usage = '.demote @member';
  readonly examples = ['.demote @22670000000'];

  async execute(context: CommandContext): Promise<void> {
    const target = await resolveMember(context, context.rawArgs.split(/\s+/)[0]);
    if (!target) {
      throw new UserError('Mention the admin to demote.');
    }
    if (isBot(context, target.actionJid)) {
      throw new UserError('Je ne peux pas retirer mes propres droits.');
    }
    if (!(await context.groups.isAdmin(context.chatJid, target.actionJid))) {
      throw new UserError('Ce membre n’est pas administrateur.');
    }

    await context.sock.groupParticipantsUpdate(context.chatJid, [target.actionJid], 'demote');
    context.groups.invalidate(context.chatJid);
    await context.reply(`⬇️ *${target.label}* n’est plus administrateur.`, [target.actionJid]);
  }
}
