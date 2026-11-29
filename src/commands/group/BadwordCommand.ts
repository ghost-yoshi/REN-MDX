import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';

const MAX_WORDS = 200;

export class BadwordFilterCommand extends Command {
  readonly name = 'antibadword';
  readonly aliases = ['badwordfilter'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Delete messages containing forbidden words';
  readonly usage = '.antibadword [on|off]';
  readonly examples = ['.antibadword on', '.antibadword off'];

  async execute(context: CommandContext): Promise<void> {
    const action = context.args[0]?.toLowerCase();
    const settings = await context.groupRepo.settings(context.chatJid);

    if (action !== 'on' && action !== 'off') {
      await context.reply(
        `⚙️ *Badword filter* : ${settings.antibadword ? 'on ✅' : 'off ❌'}\n` +
          `Words stored : *${settings.badwords.length}*\n\n` +
          `▸ *${context.prefix}antibadword on|off*\n` +
          `▸ *${context.prefix}setbadword add <word>*\n` +
          `▸ *${context.prefix}setbadword del <word>*\n` +
          `▸ *${context.prefix}setbadword list*`,
      );
      return;
    }

    const enabled = action === 'on';
    await context.groupRepo.update(context.chatJid, (current) => {
      current.antibadword = enabled;
    });

    if (enabled && settings.badwords.length === 0) {
      await context.reply(
        `✅ Filter on, but no word is stored yet. Add one with *${context.prefix}setbadword add <word>*.`,
      );
      return;
    }
    await context.reply(enabled ? '✅ Badword filter enabled.' : '❌ Badword filter disabled.');
  }
}

export class SetBadwordCommand extends Command {
  readonly name = 'setbadword';
  readonly aliases = ['badword'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Add, remove or list forbidden words';
  readonly usage = '.setbadword add|del <word> | .setbadword list';
  readonly examples = ['.setbadword add spam', '.setbadword del spam', '.setbadword list'];

  async execute(context: CommandContext): Promise<void> {
    const action = context.args[0]?.toLowerCase();
    const word = context.rawArgs.replace(/^\S+\s*/, '').trim().toLowerCase();
    const settings = await context.groupRepo.settings(context.chatJid);

    if (action === 'list' || (!action && settings.badwords.length > 0)) {
      await context.reply(
        settings.badwords.length > 0
          ? `🚫 *Forbidden words (${settings.badwords.length})*\n${settings.badwords
              .map((entry) => `▸ ${entry}`)
              .join('\n')}`
          : '📭 No forbidden word stored yet.',
      );
      return;
    }

    if ((action !== 'add' && action !== 'del') || !word) {
      throw new UserError(
        `Usage : *${context.prefix}setbadword add <word>*, *${context.prefix}setbadword del <word>* or *${context.prefix}setbadword list*.`,
      );
    }

    if (action === 'add') {
      if (settings.badwords.includes(word)) {
        throw new UserError(`*${word}* is already in the list.`);
      }
      if (settings.badwords.length >= MAX_WORDS) {
        throw new UserError(`Limit reached (${MAX_WORDS} words). Remove one first.`);
      }
      await context.groupRepo.update(context.chatJid, (current) => {
        current.badwords = [...current.badwords, word];
      });
      await context.reply(`✅ *${word}* added (${settings.badwords.length + 1} words).`);
      return;
    }

    if (!settings.badwords.includes(word)) {
      throw new UserError(`*${word}* is not in the list.`);
    }
    await context.groupRepo.update(context.chatJid, (current) => {
      current.badwords = current.badwords.filter((entry) => entry !== word);
    });
    await context.reply(`🗑️ *${word}* removed.`);
  }
}
