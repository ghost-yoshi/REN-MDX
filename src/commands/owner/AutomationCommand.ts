import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import type { BotSettings } from '../../database/BotRepository.ts';
import { UserError } from '../../core/UserError.ts';

type BooleanKey = {
  [K in keyof BotSettings]: BotSettings[K] extends boolean ? K : never;
}[keyof BotSettings];

/** Commande d'activation d'un réglage booléen global. */
export class ToggleAutomationCommand extends Command {
  readonly category = 'owner';
  override readonly ownerOnly = true;
  readonly description: string;
  readonly usage: string;
  readonly examples: readonly string[];

  constructor(
    readonly name: string,
    readonly aliases: readonly string[],
    private readonly key: BooleanKey,
    private readonly label: string,
  ) {
    super();
    this.description = `Turn ${label} on or off`;
    this.usage = `.${name} [on|off]`;
    this.examples = [`.${name} on`, `.${name} off`];
  }

  async execute(context: CommandContext): Promise<void> {
    const action = context.args[0]?.toLowerCase();
    const current = Boolean(context.botRepo.get()[this.key]);

    if (action !== 'on' && action !== 'off') {
      await context.reply(
        `⚙️ *${this.label}* : ${current ? 'on ✅' : 'off ❌'}\n\n` +
          `▸ *${context.prefix}${this.name} on*\n▸ *${context.prefix}${this.name} off*`,
      );
      return;
    }

    const enabled = action === 'on';
    await context.botRepo.update((settings) => {
      (settings as unknown as Record<string, unknown>)[this.key] = enabled;
    });
    await context.reply(`${enabled ? '✅' : '❌'} *${this.label}* ${enabled ? 'enabled' : 'disabled'}.`);
  }
}

export class AutoStatusReactCommand extends Command {
  readonly name = 'autostatusreact';
  readonly category = 'owner';
  override readonly ownerOnly = true;
  readonly description = 'React automatically to new status updates';
  readonly usage = '.autostatusreact [emoji|off]';
  readonly examples = ['.autostatusreact 🔥', '.autostatusreact off'];

  async execute(context: CommandContext): Promise<void> {
    const value = context.args[0]?.trim();
    const current = context.botRepo.get().autostatusreact;

    if (!value) {
      await context.reply(
        `⚙️ *Status reaction* : ${current ?? 'off'}\n\n▸ *${context.prefix}autostatusreact 🔥*` +
          `\n▸ *${context.prefix}autostatusreact off*`,
      );
      return;
    }
    if (value !== 'off' && [...value].length > 4) {
      throw new UserError('Send a single emoji, or *off*.');
    }

    await context.botRepo.update((settings) => {
      settings.autostatusreact = value === 'off' ? null : value;
    });
    await context.reply(value === 'off' ? '❌ Status reactions off.' : `✅ Status reactions : ${value}`);
  }
}
