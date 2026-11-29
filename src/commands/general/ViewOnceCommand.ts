import { downloadMediaMessage, type WAMessage } from '@whiskeysockets/baileys';
import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { MessageService } from '../../services/MessageService.ts';

export class ViewOnceCommand extends Command {
  readonly name = 'viewonce';
  readonly aliases = ['vv', 'reveal'];
  readonly description = 'Open a view-once photo or video in your private chat';
  readonly usage = '.vv (reply to a view-once message)';
  readonly examples = ['.vv'];
  override readonly cooldownMs = 5_000;

  async execute(context: CommandContext): Promise<void> {
    const quoted = MessageService.quoted(context.message);
    if (!quoted) {
      throw new UserError('Reply to a view-once photo or video with *.vv*.');
    }

    const source = { key: context.key, message: quoted } as WAMessage;
    const kind = MessageService.mediaKind(source);
    if (kind !== 'image' && kind !== 'video') {
      throw new UserError('That message does not contain a photo or a video.');
    }

    const buffer = (await downloadMediaMessage(source, 'buffer', {})) as Buffer;
    if (!buffer?.length) {
      throw new UserError('Could not download that media, it may have expired.');
    }

    try {
      await context.sock.sendMessage(context.senderJid, {
        [kind]: buffer,
        caption: '👁️ View-once content opened.',
      } as never);
      await context.reply('📬 Sent to your private chat.');
    } catch {
      throw new UserError('Could not send you a private message. Start a chat with me first.');
    }
  }
}
