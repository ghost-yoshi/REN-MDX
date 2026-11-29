import { Command } from '../../core/Command';
import type { CommandContext } from '../../core/types';
import { displayJid, isGroupJid } from '../../utils/jid';

export class IdCommand extends Command {
  readonly name = 'id';
  readonly aliases = ['whoami', 'qui', 'identite'];
  readonly description = 'Show your ID and the chat ID';
  readonly usage = '.id';
  readonly examples = ['.id'];

  async execute(context: CommandContext): Promise<void> {
    const lines = [
      '🆔 *Identifiants*',
      '',
      `• Vous : *${context.pushName?.trim() || displayJid(context.senderJid)}*`,
      `• Numéro : \`${displayJid(context.senderJid)}\``,
      `• JID : \`${context.senderJid}\``,
      `• Discussion : \`${context.chatJid}\``,
    ];

    if (context.isGroup && isGroupJid(context.chatJid)) {
      const metadata = await context.groups.metadata(context.chatJid);
      lines.push(`• Groupe : *${metadata.subject || 'sans nom'}*`);
    }

    lines.push(`• Propriétaire du bot : ${context.permissions.isOwner(context.senderJid) ? 'oui' : 'non'}`);
    await context.reply(lines.join('\n'));
  }
}
