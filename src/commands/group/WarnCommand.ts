import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { isSameUser } from '../../utils/jid.ts';
import { truncate } from '../../utils/text.ts';
import { isBot, resolveMember } from '../shared/resolveMember.ts';

export class WarnCommand extends Command {
  readonly name = 'warn';
  readonly aliases = ['avertir'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Warn a member; the threshold reached, they are removed';
  readonly usage = '.warn @member [reason]';
  readonly examples = ['.warn @22670000000 Unauthorised advertising'];

  async execute(context: CommandContext): Promise<void> {
    const target = await resolveMember(context, context.args[0]);
    if (!target) {
      throw new UserError('Mention the member to warn.');
    }
    if (isSameUser(target.phoneJid, context.senderJid)) {
      throw new UserError('Vous ne pouvez pas vous avertir vous-même.');
    }
    if (isBot(context, target.actionJid)) {
      throw new UserError('Je ne peux pas m’avertir moi-même.');
    }
    if (context.permissions.isOwner(target.phoneJid)) {
      throw new UserError('Impossible d’avertir le propriétaire du bot.');
    }
    if (await context.groups.isAdmin(context.chatJid, target.actionJid)) {
      throw new UserError('Un administrateur ne peut pas être averti. Rétrogradez-le d’abord.');
    }

    const reason = context.rawArgs.replace(/^\S+\s*/, '').trim() || 'Non précisée';
    const result = await context.warnings.add(context.chatJid, target.phoneJid, reason);

    if (result.kicked) {
      await context.reply(
        `🚪 *${target.label}* a atteint *${result.record.count}/${context.warnings.limit}* avertissements et a été expulsé.\n` +
          `Dernière raison : ${truncate(reason, 200)}`,
        [target.actionJid],
      );
      return;
    }

    await context.reply(
      `⚠️ *${target.label}* — avertissement *${result.record.count}/${context.warnings.limit}*\n` +
        `Raison : ${truncate(reason, 300)}\n\n` +
        `Au prochain avertissement, le membre sera expulsé automatiquement.`,
      [target.actionJid],
    );
  }
}
