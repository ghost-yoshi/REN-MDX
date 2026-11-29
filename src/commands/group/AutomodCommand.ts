import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import type { GroupSettings } from '../../database/GroupRepository.ts';

type BooleanToggle = {
  [K in keyof GroupSettings]: GroupSettings[K] extends boolean ? K : never;
}[keyof GroupSettings];

export interface AutomodSpec {
  name: string;
  aliases: readonly string[];
  key: BooleanToggle;
  label: string;
  description: string;
}

/** Commande unique pilotant un interrupteur de modération du groupe. */
export class GroupToggleCommand extends Command {
  readonly name: string;
  readonly aliases: readonly string[];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description: string;
  readonly usage: string;
  readonly examples: readonly string[];

  constructor(private readonly spec: AutomodSpec) {
    super();
    this.name = spec.name;
    this.aliases = spec.aliases;
    this.description = spec.description;
    this.usage = `.${spec.name} [on|off]`;
    this.examples = [`.${spec.name}`, `.${spec.name} on`, `.${spec.name} off`];
  }

  async execute(context: CommandContext): Promise<void> {
    const action = context.args[0]?.toLowerCase();
    const settings = await context.groupRepo.settings(context.chatJid);
    const enabled = Boolean(settings[this.spec.key]);

    if (action !== 'on' && action !== 'off') {
      await context.reply(
        `⚙️ *${this.spec.label}* : ${enabled ? 'on ✅' : 'off ❌'}\n\n` +
          `▸ *${context.prefix}${this.spec.name} on* — enable\n` +
          `▸ *${context.prefix}${this.spec.name} off* — disable`,
      );
      return;
    }

    const next = action === 'on';
    await context.groupRepo.update(context.chatJid, (current) => {
      (current as unknown as Record<string, unknown>)[this.spec.key] = next;
    });

    if (!next) {
      await context.reply(`❌ *${this.spec.label}* disabled.`);
      return;
    }

    const botIsAdmin = await context.groups.isBotAdmin(context.chatJid);
    await context.reply(
      `✅ *${this.spec.label}* enabled.` +
        (botIsAdmin ? '' : '\n\n⚠️ I am not a group admin: I cannot delete messages.'),
    );
  }
}

export const createAutomodCommands = (): Command[] =>
  [
    {
      name: 'antispam',
      aliases: ['antiflood'],
      key: 'antispam',
      label: 'Antispam',
      description: 'Delete bursts of messages from the same member',
    },
    {
      name: 'antimedia',
      aliases: ['antimedias'],
      key: 'antimedia',
      label: 'Antimedia',
      description: 'Delete images, videos, audio and documents from non-admins',
    },
    {
      name: 'antitag',
      aliases: ['antimention'],
      key: 'antitag',
      label: 'Antitag',
      description: 'Delete messages that mass-mention members',
    },
    {
      name: 'antipromote',
      aliases: ['antipromotion'],
      key: 'antipromote',
      label: 'Antipromote',
      description: 'Revert promotions made without the bot',
    },
    {
      name: 'antidemote',
      aliases: ['antidemotion'],
      key: 'antidemote',
      label: 'Antidemote',
      description: 'Revert demotions made without the bot',
    },
  ].map((spec) => new GroupToggleCommand(spec as AutomodSpec));
