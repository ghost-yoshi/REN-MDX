import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import {
  participantName,
  participantPhoneJid,
  userNumber,
} from '../../utils/jid.ts';
import { csvCell, slugify } from '../../utils/text.ts';

export class ExportMembersCommand extends Command {
  readonly name = 'export';
  readonly aliases = ['members', 'membres'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Send the member list as a CSV in private';
  readonly usage = '.export';
  readonly examples = ['.export'];

  async execute(context: CommandContext): Promise<void> {
    const metadata = await context.groups.metadata(context.chatJid, true);

    const rows: string[][] = [['numero', 'nom', 'role', 'jid']];
    const members = metadata.participants
      .map((participant) => {
        const phoneJid = participantPhoneJid(participant);
        const isAdmin = participant.admin === 'admin' || participant.admin === 'superadmin';
        return {
          numero: phoneJid ? userNumber(phoneJid) : userNumber(participant.id),
          nom: participantName(participant),
          role: isAdmin ? 'administrateur' : 'membre',
          jid: participant.id,
        };
      })
      .sort((left, right) => left.nom.localeCompare(right.nom, 'fr'));
    for (const member of members) {
      rows.push([member.numero, member.nom, member.role, member.jid]);
    }

    const csv = rows.map((row) => row.map((cell) => csvCell(cell)).join(',')).join('\r\n');
    const fileName = `${slugify(metadata.subject || 'groupe')}-membres.csv`;
    const caption = `📄 *${metadata.subject || 'Groupe'}* — ${metadata.participants.length} membre(s).`;

    try {
      await context.sock.sendMessage(context.senderJid, {
        document: Buffer.from(`\uFEFF${csv}`, 'utf8'),
        fileName,
        mimetype: 'text/csv',
        caption,
      });
      await context.reply('📬 La liste des membres vous a été envoyée en message privé.');
    } catch (error) {
      context.logger.debug({ error }, 'Envoi du CSV en privé impossible');
      throw new UserError(
        'Impossible de vous envoyer le fichier en privé. Vérifiez que vous autorisez les messages du bot.',
      );
    }
  }
}
