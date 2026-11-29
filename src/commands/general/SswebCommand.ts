import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';

const HOST_PATTERN = /^[a-z0-9.-]+\.[a-z]{2,}$/i;
const PRIVATE_HOST = /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|169\.254\.|::1)/i;

export class SswebCommand extends Command {
  readonly name = 'ssweb';
  readonly aliases = ['screenshot', 'screen'];
  readonly category = 'tools';
  readonly description = 'Take a screenshot of a website';
  readonly usage = '.ssweb <url>';
  readonly examples = ['.ssweb example.com'];
  override readonly cooldownMs = 12_000;

  async execute(context: CommandContext): Promise<void> {
    let input = context.rawArgs.trim();
    if (!input) {
      throw new UserError(`Send a website : *${context.prefix}ssweb example.com*`);
    }
    if (!/^https?:\/\//i.test(input)) input = `https://${input}`;

    let url: URL;
    try {
      url = new URL(input);
    } catch {
      throw new UserError('That URL is not valid.');
    }
    if (!HOST_PATTERN.test(url.hostname) || PRIVATE_HOST.test(url.hostname)) {
      throw new UserError('Only public websites can be captured (no local or private addresses).');
    }
    if (!context.config.apis.enabled) {
      throw new UserError('External APIs are disabled (EXTERNAL_APIS_ENABLED=false).');
    }

    const endpoint = `${context.config.apis.screenshot}/${url.toString()}`;
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(40_000) }).catch(() => null);
    if (!response?.ok) {
      throw new UserError('The screenshot service did not answer. Try again in a moment.');
    }

    const type = response.headers.get('content-type') ?? '';
    if (!type.startsWith('image/')) {
      throw new UserError('The screenshot service returned no image for that page.');
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 1_000) {
      throw new UserError('The screenshot came back empty. Try another URL.');
    }

    await context.replyImage(buffer, `📸 ${url.hostname}`);
  }
}
