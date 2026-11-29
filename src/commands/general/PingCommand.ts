import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';

const START = Date.now();

export class PingCommand extends Command {
  readonly name = 'ping';
  readonly aliases = ['speed'];
  readonly description = 'Check that the bot is alive and how fast it answers';
  readonly usage = '.ping';
  readonly examples = ['.ping'];
  override readonly cooldownMs = 3_000;

  async execute(context: CommandContext): Promise<void> {
    const startedAt = Date.now();
    const memory = process.memoryUsage().rss / (1024 * 1024);
    const uptimeMinutes = Math.round((Date.now() - START) / 60_000);
    const elapsed = Math.max(1, Date.now() - startedAt);
    const content = `🏓 *Pong!*\n\n• Round trip : *${elapsed} ms*\n• Uptime : *${uptimeMinutes} min*\n• Memory : *${memory.toFixed(0)} MB*\n• Node : *${process.version}*`;
    await context.reply(content);
  }
}
