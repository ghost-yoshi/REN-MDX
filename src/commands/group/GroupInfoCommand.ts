import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { formatDate, truncate } from '../../utils/text.ts';

export class GroupInfoCommand extends Command {
  readonly name = 'groupinfo';
  readonly aliases = ['infos', 'ginfo'];
  readonly category = 'group';
  override readonly scope = 'group';
  readonly description = 'Show group information and settings';
  readonly usage = '.groupinfo';
  readonly examples = ['.groupinfo'];

  async execute(context: CommandContext): Promise<void> {
    const metadata = await context.groups.metadata(context.chatJid, true);
    const admins = metadata.participants.filter(
      (participant) => participant.admin === 'admin' || participant.admin === 'superadmin',
    );
    const botIsAdmin = await context.groups.isBotAdmin(context.chatJid);

    const lines = [
      `📋 *${metadata.subject || 'Groupe sans nom'}*`,
      '',
      `• Identifiant : \`${metadata.id}\``,
      `• Créé le : ${formatDate(metadata.creation)}`,
      `• Propriétaire : ${metadata.owner ? `\`${metadata.owner.split('@')[0]}\`` : 'inconnu'}`,
      `• Membres : *${metadata.participants.length}*`,
      `• Administrateurs : *${admins.length}*`,
      `• Envoi : ${metadata.announce ? '🔇 réservé aux admins' : '🔊 ouvert à tous'}`,
      `• Réglages : ${metadata.restrict ? '🔒 verrouillés' : '🔓 ouverts aux membres'}`,
      `• Bot administrateur : ${botIsAdmin ? 'oui' : 'non'}`,
    ];

    if (metadata.desc) {
      lines.push('', `*Description :*\n${truncate(metadata.desc, 400)}`);
    }

    await context.reply(lines.join('\n'));
  }
}
