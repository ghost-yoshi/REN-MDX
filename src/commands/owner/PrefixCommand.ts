import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';

export class PrefixCommand extends Command {
  readonly name = 'setprefix';
  readonly aliases = ['prefix'];
  readonly category = 'owner';
  override readonly ownerOnly = true;
  readonly description = 'Change the command prefix without restarting';
  readonly usage = '.setprefix <symbol>';
  readonly examples = ['.setprefix !', '.setprefix /'];

  async execute(context: CommandContext): Promise<void> {
    const value = context.args[0]?.trim();
    if (!value) {
      throw new UserError(`Current prefix : *${context.prefix}*. Usage : *.setprefix !*`);
    }
    if (/\s/.test(value) || value.length > 3) {
      throw new UserError('The prefix must be 1 to 3 characters, without spaces.');
    }

    await context.botRepo.update((settings) => {
      settings.prefix = value;
    });
    await context.reply(`✅ Prefix changed to *${value}*. Example : *${value}menu*`);
  }
}
