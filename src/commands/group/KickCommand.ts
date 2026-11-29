import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { isSameUser } from '../../utils/jid.ts';
import { isBot, resolveMember } from '../shared/resolveMember.ts';

export class KickCommand extends Command {
  readonly name = 'kick';
  readonly aliases = ['remove', 'ban', 'expulser'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  override readonly botAdminRequired = true;
  readonly description = 'Remove a member from the group';
  readonly usage = '.kick @member';
  readonly examples = ['.kick @22670000000', 'Reply to a message with .kick'];

  async execute(context: CommandContext): Promise<void> {
    const target = await resolveMember(context, context.rawArgs.split(/\s+/)[0]);
    if (!target) {
      throw new UserError(`Mention the member to remove, for example *${context.prefix}kick @22670000000*.`);
    }
    if (isSameUser(target.actionJid, context.senderJid)) {
      throw new UserError('Vous ne pouvez pas vous expulser vous-même.');
    }
    if (isBot(context, target.actionJid)) {
      throw new UserError('Je ne peux pas m’expulser moi-même.');
    }
    if (context.permissions.isOwner(target.actionJid)) {
      throw new UserError('Impossible d’expulser le propriétaire du bot.');
    }
    if (await context.groups.isAdmin(context.chatJid, target.actionJid)) {
      throw new UserError('Retirez d’abord le statut d’administrateur de ce membre.');
    }

    await context.sock.groupParticipantsUpdate(context.chatJid, [target.actionJid], 'remove');
    context.groups.invalidate(context.chatJid);
    await context.reply(`🚪 *${target.label}* a été retiré du groupe.`, [target.actionJid]);
  }
}
