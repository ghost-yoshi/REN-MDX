import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';

export class GroupSettingsCommand extends Command {
  readonly name = 'group';
  readonly aliases = ['groupe', 'groupsettings'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  override readonly botAdminRequired = true;
  readonly description = 'Open or close the group, lock or unlock its settings';
  readonly usage = '.group [open|close|lock|unlock]';
  readonly examples = ['.group close', '.group open', '.group lock'];

  async execute(context: CommandContext): Promise<void> {
    const action = context.args[0]?.toLowerCase();

    switch (action) {
      case 'fermer':
      case 'close':
        await context.sock.groupSettingUpdate(context.chatJid, 'announcement');
        await context.reply('🔇 Groupe fermé : seuls les administrateurs peuvent écrire.');
        return;
      case 'ouvrir':
      case 'open':
        await context.sock.groupSettingUpdate(context.chatJid, 'not_announcement');
        await context.reply('🔊 Groupe ouvert : tous les membres peuvent écrire.');
        return;
      case 'verrouiller':
      case 'lock':
        await context.sock.groupSettingUpdate(context.chatJid, 'locked');
        await context.reply('🔒 Réglages verrouillés : seuls les administrateurs peuvent modifier le groupe.');
        return;
      case 'deverrouiller':
      case 'deverrouillé':
      case 'unlock':
        await context.sock.groupSettingUpdate(context.chatJid, 'unlocked');
        await context.reply('🔓 Réglages déverrouillés : les membres peuvent modifier le groupe.');
        return;
      default:
        throw new UserError(
          `Use *${context.prefix}group close*, *${context.prefix}group open*, ` +
            `*${context.prefix}group lock* or *${context.prefix}group unlock*.`,
        );
    }
  }
}
