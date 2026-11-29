import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';

export class SetnameCommand extends Command {
  readonly name = 'setname';
  readonly aliases = ['botname'];
  readonly category = 'owner';
  override readonly ownerOnly = true;
  readonly description = 'Change the bot display name';
  readonly usage = '.setname <name>';
  readonly examples = ['.setname Sentinelle'];

  async execute(context: CommandContext): Promise<void> {
    const name = context.rawArgs.trim();
    if (!name) {
      throw new UserError(`Give a name : *${context.prefix}setname Sentinelle*`);
    }
    if (name.length > 40) {
      throw new UserError('Name too long (40 characters max).');
    }

    await context.botRepo.update((settings) => {
      settings.botName = name;
    });

    let profileUpdated = false;
    try {
      await context.sock.updateProfileName(name);
      profileUpdated = true;
    } catch (error) {
      context.logger.debug({ error }, 'WhatsApp profile name not updated');
    }

    await context.reply(
      `✅ Bot name set to *${name}*.` +
        (profileUpdated ? '\nWhatsApp profile updated.' : '\nWhatsApp profile could not be updated.'),
    );
  }
}
