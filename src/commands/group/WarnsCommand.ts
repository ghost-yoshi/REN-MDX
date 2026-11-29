import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { formatDate } from '../../utils/text.ts';
import { isSameUser } from '../../utils/jid.ts';
import { resolveMember } from '../shared/resolveMember.ts';

export class WarnsCommand extends Command {
  readonly name = 'warns';
  readonly aliases = ['avertissements'];
  readonly category = 'group';
  override readonly scope = 'group';
  readonly description = 'Show the warnings of a member';
  readonly usage = '.warns [@member]';
  readonly examples = ['.warns', '.warns @22670000000'];

  async execute(context: CommandContext): Promise<void> {
    const hasTarget = Boolean(context.mentions[0] ?? context.args[0]);
    const target = hasTarget ? await resolveMember(context, context.args[0]) : null;
    const targetJid = target?.phoneJid ?? context.senderJid;

    if (!isSameUser(targetJid, context.senderJid)) {
      const allowed = await context.permissions.isGroupAdminOrOwner(context.chatJid, context.senderJid);
      if (!allowed) {
        await context.reply('Vous ne pouvez consulter que vos propres avertissements.');
        return;
      }
    }

    const record = await context.warnings.list(context.chatJid, targetJid);
    if (!record || record.count === 0) {
      await context.reply(
        `✅ Aucun avertissement pour *${target?.label ?? 'vous'}*.\nSeuil d’expulsion : ${context.warnings.limit}.`,
      );
      return;
    }

    const lines = [
      `⚠️ *${target?.label ?? 'Votre compte'}* — *${record.count}/${context.warnings.limit}* avertissement(s)`,
      `Dernière mise à jour : ${formatDate(record.updatedAt)}`,
      '',
      '*Raisons :*',
      ...record.reasons.map((reason, index) => `${index + 1}. ${reason}`),
    ];
    await context.reply(lines.join('\n'), target ? [target.actionJid] : []);
  }
}
