import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { truncate } from '../../utils/text.ts';

interface TikwmResponse {
  code?: number;
  msg?: string;
  data?: {
    title?: string;
    play?: string;
    wmplay?: string;
    music?: string;
    duration?: number;
    author?: { nickname?: string; unique_id?: string };
  };
}

const URL_PATTERN = /https?:\/\/(?:www\.|vt\.|vm\.|m\.)?tiktok\.com\/\S+/i;

export class TiktokCommand extends Command {
  readonly name = 'tiktok';
  readonly aliases = ['tt'];
  readonly category = 'tools';
  readonly description = 'Download a TikTok video (no watermark when available)';
  readonly usage = '.tiktok <link>';
  readonly examples = ['.tiktok https://www.tiktok.com/@user/video/123'];
  override readonly cooldownMs = 10_000;

  async execute(context: CommandContext): Promise<void> {
    const link = context.rawArgs.match(URL_PATTERN)?.[0];
    if (!link) {
      throw new UserError(`Send a TikTok link : *${context.prefix}tiktok https://vm.tiktok.com/…*`);
    }
    if (!context.config.apis.enabled) {
      throw new UserError('External APIs are disabled (EXTERNAL_APIS_ENABLED=false).');
    }

    const endpoint = `${context.config.apis.tiktok}/?url=${encodeURIComponent(link)}`;
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(25_000) }).catch(() => null);
    if (!response?.ok) {
      throw new UserError('The TikTok resolver is unreachable right now. Try again later.');
    }

    const payload = (await response.json().catch(() => null)) as TikwmResponse | null;
    const data = payload?.data;
    const videoUrl = data?.play || data?.wmplay;
    if (!videoUrl) {
      throw new UserError('Could not resolve that link (private, deleted or region-locked video).');
    }

    const author = data?.author?.unique_id ? `@${data.author.unique_id}` : 'unknown author';
    const caption = `🎵 *${truncate(data?.title?.trim() || 'TikTok video', 250)}*\n👤 ${author}`;

    await context.sock.sendMessage(
      context.chatJid,
      { video: { url: videoUrl }, caption, mimetype: 'video/mp4' },
      { quoted: context.message },
    );

    if (data?.music) {
      await context.sock
        .sendMessage(
          context.chatJid,
          { audio: { url: data.music }, mimetype: 'audio/mp4', ptt: false },
          { quoted: context.message },
        )
        .catch(() => undefined);
    }
  }
}
