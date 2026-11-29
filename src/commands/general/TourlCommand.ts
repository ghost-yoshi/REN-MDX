import { downloadMediaMessage, type WAMessage } from '@whiskeysockets/baileys';
import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { MessageService } from '../../services/MessageService.ts';

const MAX_BYTES = 20 * 1024 * 1024;

export class TourlCommand extends Command {
  readonly name = 'tourl';
  readonly aliases = ['upload'];
  readonly category = 'tools';
  readonly description = 'Upload the replied media and get a public link';
  readonly usage = '.tourl (reply to a media)';
  readonly examples = ['.tourl'];
  override readonly cooldownMs = 15_000;

  async execute(context: CommandContext): Promise<void> {
    const quoted = MessageService.quoted(context.message);
    const source = quoted
      ? ({ key: context.key, message: quoted } as WAMessage)
      : context.message;
    const kind = MessageService.mediaKind(source);
    if (!kind) {
      throw new UserError('Reply to an image, video, audio or document with *.tourl*.');
    }
    if (!context.config.apis.enabled) {
      throw new UserError('External APIs are disabled (EXTERNAL_APIS_ENABLED=false).');
    }

    const buffer = (await downloadMediaMessage(source, 'buffer', {})) as Buffer;
    if (!buffer?.length) throw new UserError('Could not download that media.');
    if (buffer.length > MAX_BYTES) {
      throw new UserError('File too large (20 MB max).');
    }

    const extension =
      kind === 'image' ? 'jpg' : kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'bin';
    const form = new FormData();
    form.append('reqtype', 'fileupload');
    form.append('fileToUpload', new Blob([new Uint8Array(buffer)]), `upload.${extension}`);

    const response = await fetch(context.config.apis.upload, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(60_000),
    }).catch(() => null);
    const text = (await response?.text().catch(() => ''))?.trim() ?? '';

    if (!response?.ok || !/^https?:\/\//i.test(text)) {
      throw new UserError('Upload failed. The hosting service is unavailable right now.');
    }
    await context.reply(`🔗 ${text}`);
  }
}
