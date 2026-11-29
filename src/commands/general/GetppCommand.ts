import { Command } from '../../core/Command';
import type { CommandContext } from '../../core/types';
import { displayJid } from '../../utils/jid';
import { resolveMember } from '../shared/resolveMember';

export class GetppCommand extends Command {
  readonly name = 'getpp';
  readonly aliases = ['pp', 'avatar'];
  readonly description = 'Send the profile picture of a member';
  readonly usage = '.getpp [@member]';
  readonly examples = ['.getpp', '.getpp @22670000000'];

  async execute(context: CommandContext): Promise<void> {
    let target = context.chatJid.endsWith('@g.us') ? context.senderJid : context.chatJid;
    const resolved = await resolveMember(context, context.args[0]);
    if (resolved) target = resolved.actionJid;

    let url: string | undefined;
    try {
      url = await context.sock.profilePictureUrl(target, 'image');
    } catch {
      url = undefined;
    }

    if (!url) {
      await context.reply(`🖼️ *${displayJid(target)}* has no visible profile picture.`);
      return;
    }
    await context.sock.sendMessage(
      context.chatJid,
      { image: { url }, caption: `🖼️ Profile picture of *${displayJid(target)}*` },
      { quoted: context.message },
    );
  }
}
