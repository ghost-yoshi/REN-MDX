import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';

const CATEGORY_TITLES: Record<string, string> = {
  general: '📁 General',
  group: '🛡️ Group',
  owner: '👑 Owner',
  tools: '🧰 Tools',
  ai: '🤖 AI',
};

const CATEGORY_ORDER = ['general', 'group', 'tools', 'ai', 'owner'];

export class MenuCommand extends Command {
  readonly name = 'menu';
  readonly aliases = ['help', 'list'];
  readonly description = 'Show every available command';
  readonly usage = '.menu [command]';
  readonly examples = ['.menu', '.menu broadcast'];
  override readonly cooldownMs = 5_000;

  async execute(context: CommandContext): Promise<void> {
    const requested = context.args[0]?.replace(/^[^\w]+/, '');
    if (requested) {
      const command = context.registry.find(requested);
      if (!command) {
        await context.reply(`No command named *${requested}*. Type *${context.prefix}menu*.`);
        return;
      }
      await context.reply(this.describe(command, context.prefix));
      return;
    }

    const settings = context.botRepo.get();
    const sections = new Map<string, Command[]>();
    for (const command of context.registry.all()) {
      const list = sections.get(command.category) ?? [];
      list.push(command);
      sections.set(command.category, list);
    }

    const lines: string[] = [
      `╭─── *${settings.botName}* ───`,
      `│ Prefix : *${context.prefix}*`,
      `│ Commands : *${context.registry.size}*`,
      `│ Mode : *${settings.mode}*`,
      '╰──────────────',
    ];

    const ordered = [
      ...CATEGORY_ORDER.filter((category) => sections.has(category)),
      ...[...sections.keys()].filter((category) => !CATEGORY_ORDER.includes(category)),
    ];

    for (const category of ordered) {
      const commands = sections.get(category);
      if (!commands) continue;
      lines.push('', `*${CATEGORY_TITLES[category] ?? category}*`);
      for (const command of commands) {
        const badge = command.ownerOnly ? ' 👑' : command.groupAdminOnly ? ' 🔒' : '';
        lines.push(`▸ *${context.prefix}${command.name}*${badge} — ${command.description}`);
      }
    }

    lines.push(
      '',
      '👑 owner · 🔒 group admin',
      `Details for one command : *${context.prefix}menu broadcast*`,
    );

    await context.reply(lines.join('\n'));
  }

  private describe(command: Command, prefix: string): string {
    const lines: string[] = [
      `*${prefix}${command.name}*`,
      command.description,
      '',
      `*Usage:* ${command.usage || `${prefix}${command.name}`}`,
    ];
    if (command.aliases.length > 0) {
      lines.push(`*Aliases:* ${command.aliases.map((alias) => `${prefix}${alias}`).join(', ')}`);
    }
    if (command.examples.length > 0) {
      lines.push('', '*Examples:*', ...command.examples.map((example) => `▸ ${example}`));
    }
    const restrictions: string[] = [];
    if (command.ownerOnly) restrictions.push('bot owner');
    if (command.groupAdminOnly) restrictions.push('group admins');
    if (command.botAdminRequired) restrictions.push('bot must be admin');
    if (command.scope === 'group') restrictions.push('group only');
    if (command.scope === 'private') restrictions.push('private chat only');
    if (restrictions.length > 0) {
      lines.push('', `*Restricted to:* ${restrictions.join(', ')}`);
    }
    return lines.join('\n');
  }
}
