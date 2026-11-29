import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { isSameUser } from '../../utils/jid.ts';
import { isBot, resolveMember } from '../shared/resolveMember.ts';

export class PromoteCommand extends Command {
  readonly name = 'promote';
  readonly aliases = ['admin', 'promouvoir'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  override readonly botAdminRequired = true;
  readonly description = 'Make a member a group admin';
  readonly usage = '.promote @member';
  readonly examples = ['.promote @22670000000'];

  async execute(context: CommandContext): Promise<void> {
    const target = await resolveMember(context, context.rawArgs.split(/\s+/)[0]);
    if (!target) {
      throw new UserError('Mention the member to promote.');
    }
    if (isBot(context, target.actionJid)) {
      throw new UserError('Je suis déjà le bot du groupe.');
    }
    if (isSameUser(target.actionJid, context.senderJid)) {
      throw new UserError('Vous êtes déjà administrateur.');
    }
    if (await context.groups.isAdmin(context.chatJid, target.actionJid)) {
      throw new UserError('Ce membre est déjà administrateur.');
    }

    await context.sock.groupParticipantsUpdate(context.chatJid, [target.actionJid], 'promote');
    context.groups.invalidate(context.chatJid);
    await context.reply(`⭐ *${target.label}* est désormais administrateur.`, [target.actionJid]);
  }
}
