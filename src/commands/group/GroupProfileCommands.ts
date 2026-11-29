import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';

export class GroupNameCommand extends Command {
  readonly name = 'gname';
  readonly aliases = ['setgname', 'groupname'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  override readonly botAdminRequired = true;
  readonly description = 'Rename the group';
  readonly usage = '.gname <new name>';
  readonly examples = ['.gname My awesome group'];

  async execute(context: CommandContext): Promise<void> {
    const name = context.rawArgs.trim();
    if (!name) throw new UserError(`Give the new name : *${context.prefix}gname My group*`);
    if (name.length > 100) throw new UserError('Name too long (100 characters max).');

    await context.sock.groupUpdateSubject(context.chatJid, name);
    context.groups.invalidate(context.chatJid);
    await context.reply(`✅ Group renamed to *${name}*.`);
  }
}

export class GroupDescCommand extends Command {
  readonly name = 'gdesc';
  readonly aliases = ['setgdesc', 'setdesc', 'groupdesc'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  override readonly botAdminRequired = true;
  readonly description = 'Change the group description';
  readonly usage = '.gdesc <text>';
  readonly examples = ['.gdesc Rules: be kind, no spam.'];

  async execute(context: CommandContext): Promise<void> {
    const description = context.rawArgs.trim();
    await context.sock.groupUpdateDescription(context.chatJid, description);
    context.groups.invalidate(context.chatJid);
    await context.reply(description ? '✅ Group description updated.' : '✅ Group description cleared.');
  }
}

export class GroupLinkCommand extends Command {
  readonly name = 'glink';
  readonly aliases = ['invitelink', 'grouplink'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Show the group invite link';
  readonly usage = '.glink';
  readonly examples = ['.glink'];

  async execute(context: CommandContext): Promise<void> {
    const code = await context.sock.groupInviteCode(context.chatJid);
    await context.reply(`🔗 https://chat.whatsapp.com/${code}`);
  }
}

export class GroupRevokeCommand extends Command {
  readonly name = 'revoke';
  readonly aliases = ['resetlink'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  override readonly botAdminRequired = true;
  readonly description = 'Reset the invite link (old link stops working)';
  readonly usage = '.revoke';
  readonly examples = ['.revoke'];

  async execute(context: CommandContext): Promise<void> {
    await context.sock.groupRevokeInvite(context.chatJid);
    const code = await context.sock.groupInviteCode(context.chatJid);
    await context.reply(`♻️ New invite link : https://chat.whatsapp.com/${code}`);
  }
}
