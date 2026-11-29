import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { displayJid, toUserJid, userNumber } from '../../utils/jid.ts';

function resolveNumber(input?: string): string | null {
  if (!input) return null;
  const jid = toUserJid(input);
  if (!jid) return null;
  const number = userNumber(jid);
  return number.length >= 6 ? number : null;
}

export class SetSudoCommand extends Command {
  readonly name = 'setsudo';
  readonly aliases = ['addsudo'];
  readonly category = 'owner';
  override readonly ownerOnly = true;
  readonly description = 'Allow a number to use owner commands';
  readonly usage = '.setsudo 22670000000';
  readonly examples = ['.setsudo 22670000000', 'Reply to someone with .setsudo'];

  async execute(context: CommandContext): Promise<void> {
    const quoted = context.message.key.participant;
    const number =
      resolveNumber(context.rawArgs) ?? (quoted ? userNumber(quoted) : null) ?? resolveNumber(context.args[0]);
    if (!number) {
      throw new UserError(`Give a number : *${context.prefix}setsudo 22670000000*`);
    }

    const settings = context.botRepo.get();
    if (settings.sudo.includes(number)) {
      throw new UserError(`*${displayJid(`${number}@s.whatsapp.net`)}* is already a sudo.`);
    }
    await context.botRepo.update((current) => {
      current.sudo = [...current.sudo, number];
    });
    await context.reply(`✅ *${number}* can now use owner commands.`);
  }
}

export class DelSudoCommand extends Command {
  readonly name = 'delsudo';
  readonly aliases = ['rmsudo', 'removesudo'];
  readonly category = 'owner';
  override readonly ownerOnly = true;
  readonly description = 'Remove a number from the sudo list';
  readonly usage = '.delsudo 22670000000';
  readonly examples = ['.delsudo 22670000000'];

  async execute(context: CommandContext): Promise<void> {
    const number = resolveNumber(context.rawArgs) ?? resolveNumber(context.args[0]);
    if (!number) {
      throw new UserError(`Give a number : *${context.prefix}delsudo 22670000000*`);
    }
    if (!context.botRepo.get().sudo.includes(number)) {
      throw new UserError(`*${number}* is not a sudo.`);
    }
    await context.botRepo.update((current) => {
      current.sudo = current.sudo.filter((entry) => entry !== number);
    });
    await context.reply(`🗑️ *${number}* removed from the sudo list.`);
  }
}

export class ListSudoCommand extends Command {
  readonly name = 'listsudo';
  readonly aliases = ['sudos'];
  readonly category = 'owner';
  readonly description = 'List owner and sudo numbers';
  readonly usage = '.listsudo';
  readonly examples = ['.listsudo'];

  async execute(context: CommandContext): Promise<void> {
    const settings = context.botRepo.get();
    const lines = ['👑 *Owners*', ...context.config.owners.map((owner) => `▸ +${owner}`)];
    lines.push('', '🛡️ *Sudos*');
    lines.push(
      ...(settings.sudo.length > 0 ? settings.sudo.map((entry) => `▸ +${entry}`) : ['▸ none']),
    );
    await context.reply(lines.join('\n'));
  }
}
