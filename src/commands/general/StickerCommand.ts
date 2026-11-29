import { downloadMediaMessage, type WAMessage } from '@whiskeysockets/baileys';
import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { MessageService } from '../../services/MessageService.ts';

export class StickerCommand extends Command {
  readonly name = 'sticker';
  readonly aliases = ['s', 'stick'];
  readonly description = 'Turn an image into a WhatsApp sticker';
  readonly usage = '.sticker (reply to an image)';
  readonly examples = ['.sticker', '.s'];
  override readonly cooldownMs = 4_000;

  async execute(context: CommandContext): Promise<void> {
    const quoted = MessageService.quoted(context.message);
    const source = quoted
      ? ({ key: context.key, message: quoted } as WAMessage)
      : context.message;
    const kind = MessageService.mediaKind(source);

    if (!kind) {
      throw new UserError('Reply to an image (or send one) with *.sticker*.');
    }
    if (kind === 'video') {
      throw new UserError(
        'Video stickers need ffmpeg on the host and are not supported yet. Send an image instead.',
      );
    }
    if (kind === 'audio' || kind === 'document') {
      throw new UserError('Only images can be turned into stickers.');
    }
    if (!context.media.available) {
      throw new UserError(
        'Image conversion is unavailable: install the optional *sharp* package (npm install sharp).',
      );
    }

    const buffer = (await downloadMediaMessage(source, 'buffer', {})) as Buffer;
    if (!buffer?.length) {
      throw new UserError('Could not download that image. Try sending it again.');
    }

    const sticker = await context.media.toSticker(buffer);
    const pack = context.botRepo.get().botName;
    await context.sock.sendMessage(
      context.chatJid,
      { sticker, mimetype: 'image/webp', fileName: `${pack}.webp` },
      { quoted: context.message },
    );
  }
}
