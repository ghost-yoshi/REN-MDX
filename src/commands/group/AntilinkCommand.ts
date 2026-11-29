import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';

export class AntilinkCommand extends Command {
  readonly name = 'antilink';
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Delete links posted by non-admin members';
  readonly usage = '.antilink [on|off]';
  readonly examples = ['.antilink', '.antilink on', '.antilink off'];

  async execute(context: CommandContext): Promise<void> {
    const settings = await context.groupRepo.settings(context.chatJid);
    const action = context.args[0]?.toLowerCase();

    if (!action) {
      await context.reply(
        `🔗 *Antilink* : ${settings.antilink ? 'activé ✅' : 'désactivé ❌'}\n\n` +
          `▸ *${context.prefix}antilink on* — active la suppression\n` +
          `▸ *${context.prefix}antilink off* — la désactive\n\n` +
          `Un lien publié par un membre non administrateur est supprimé et vaut un avertissement.`,
      );
      return;
    }

    if (action !== 'on' && action !== 'off') {
      throw new UserError('Utilisez *.antilink on* ou *.antilink off*.');
    }

    const enabled = action === 'on';
    await context.groupRepo.update(context.chatJid, (current) => {
      current.antilink = enabled;
    });

    if (!enabled) {
      await context.reply('🔗 Antilink désactivé. Les liens ne sont plus filtrés.');
      return;
    }

    const botIsAdmin = await context.groups.isBotAdmin(context.chatJid);
    await context.reply(
      '🔗 Antilink activé. Les liens des membres non administrateurs seront supprimés et signalés.' +
        (botIsAdmin ? '' : '\n\n⚠️ Je ne suis pas administrateur : je ne pourrai pas supprimer les messages.'),
    );
  }
}
