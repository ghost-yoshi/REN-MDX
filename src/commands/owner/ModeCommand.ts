import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';

export class ModeCommand extends Command {
  readonly name = 'mode';
  readonly aliases = ['botmode'];
  readonly category = 'owner';
  override readonly ownerOnly = true;
  readonly description = 'Switch between public and private mode';
  readonly usage = '.mode [public|private]';
  readonly examples = ['.mode', '.mode private'];

  async execute(context: CommandContext): Promise<void> {
    const action = context.args[0]?.toLowerCase();
    const current = context.botRepo.get().mode;

    if (action !== 'public' && action !== 'private') {
      await context.reply(
        `⚙️ Mode : *${current}*\n\n▸ *${context.prefix}mode public* — everyone can use commands\n` +
          `▸ *${context.prefix}mode private* — owner and sudos only`,
      );
      return;
    }

    await context.botRepo.update((settings) => {
      settings.mode = action;
    });
    await context.reply(
      action === 'private'
        ? '🔒 Private mode on : only the owner and sudos trigger commands.'
        : '🌍 Public mode on : everyone can use commands.',
    );
  }
}
