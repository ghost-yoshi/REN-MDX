import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { userNumber } from '../../utils/jid.ts';

/** Mentionne tous les membres, avec ou sans affichage de la liste. */
export class TagAllCommand extends Command {
  readonly name = 'tagall';
  readonly aliases = ['everyone', 'mentionall'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Mention every member of the group';
  readonly usage = '.tagall [message]';
  readonly examples = ['.tagall Meeting in 10 minutes', '.tagall'];
  override readonly cooldownMs = 10_000;

  async execute(context: CommandContext): Promise<void> {
    const message = context.rawArgs.trim() || '📢 Attention everyone!';
    const metadata = await context.groups.metadata(context.chatJid, true);
    const mentions = metadata.participants
      .filter((participant) => userNumber(participant.id) !== userNumber(context.sock.user?.id))
      .map((participant) => participant.id);

    await context.reply(`${message}\n\n${mentions.map((jid) => `@${userNumber(jid)}`).join(' ')}`, mentions);
  }
}

export class HidetagCommand extends Command {
  readonly name = 'hidetag';
  readonly aliases = ['ht'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Send a message mentioning everyone invisibly';
  readonly usage = '.hidetag <message>';
  readonly examples = ['.hidetag Meeting in 10 minutes'];
  override readonly cooldownMs = 10_000;

  async execute(context: CommandContext): Promise<void> {
    const message = context.rawArgs.trim();
    if (!message) {
      await context.reply(`Add a message : *${context.prefix}hidetag Meeting at 18:00*`);
      return;
    }
    const metadata = await context.groups.metadata(context.chatJid, true);
    const mentions = metadata.participants.map((participant) => participant.id);
    await context.reply(message, mentions);
  }
}
