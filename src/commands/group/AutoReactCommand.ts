import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';

export class AutoReactCommand extends Command {
  readonly name = 'autoreact';
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'React automatically to every message in this group';
  readonly usage = '.autoreact [emoji|off]';
  readonly examples = ['.autoreact 🔥', '.autoreact off'];

  async execute(context: CommandContext): Promise<void> {
    const value = context.args[0]?.trim();
    const settings = await context.groupRepo.settings(context.chatJid);

    if (!value) {
      await context.reply(
        `⚙️ *Autoreact* : ${settings.autoreact ?? 'off'}\n\n` +
          `▸ *${context.prefix}autoreact 🔥* — react to every message\n` +
          `▸ *${context.prefix}autoreact off* — stop reacting`,
      );
      return;
    }
    if (value !== 'off' && [...value].length > 4) {
      throw new UserError('Send a single emoji, or *off*.');
    }

    await context.groupRepo.update(context.chatJid, (current) => {
      current.autoreact = value === 'off' ? null : value;
    });
    await context.reply(value === 'off' ? '❌ Autoreact disabled.' : `✅ Autoreact set to ${value}`);
  }
}
