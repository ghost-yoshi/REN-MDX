import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import {
  displayJid,
  participantName,
  participantPhoneJid,
  userNumber,
} from '../../utils/jid.ts';
import { formatDate } from '../../utils/text.ts';

const MAX_LISTED = 40;

export class InactiveCommand extends Command {
  readonly name = 'inactive';
  readonly aliases = ['inactifs'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'List members without a message for N days';
  readonly usage = '.inactive [days=30]';
  readonly examples = ['.inactive', '.inactive 7'];

  async execute(context: CommandContext): Promise<void> {
    const rawDays = Number.parseInt(context.args[0] ?? '30', 10);
    const days = Number.isFinite(rawDays) ? Math.min(365, Math.max(1, rawDays)) : 30;
    const threshold = Date.now() - days * 24 * 60 * 60 * 1000;

    const metadata = await context.groups.metadata(context.chatJid, true);
    const activity = await context.activityRepo.snapshot(context.chatJid);
    const botJid = context.sock.user?.id;

    const inactive = metadata.participants
      .filter((participant) => userNumber(participant.id) !== userNumber(botJid))
      .map((participant) => {
        const phoneJid = participantPhoneJid(participant);
        const key = phoneJid ? userNumber(phoneJid) : userNumber(participant.id);
        return {
          participant,
          mentionJid: phoneJid ?? participant.id,
          label: participantName(participant),
          lastSeen: activity[key] ?? 0,
        };
      })
      .filter((entry) => entry.lastSeen < threshold)
      .sort((left, right) => left.lastSeen - right.lastSeen);

    if (inactive.length === 0) {
      await context.reply(`✅ Aucun membre inactif depuis ${days} jour(s) parmi ceux suivis.`);
      return;
    }

    const listed = inactive.slice(0, MAX_LISTED);
    const never = inactive.filter((entry) => entry.lastSeen === 0).length;
    const lines = [
      `💤 *${inactive.length}* membre(s) sans message depuis au moins *${days}* jour(s).`,
      `• Jamais vus depuis le démarrage : *${never}*`,
      '',
      ...listed.map((entry) => {
        const suffix = entry.lastSeen === 0 ? 'jamais vu' : `dernier : ${formatDate(entry.lastSeen)}`;
        return `• ${entry.label} — \`${displayJid(entry.mentionJid)}\` (${suffix})`;
      }),
    ];
    if (inactive.length > listed.length) {
      lines.push(`… et *${inactive.length - listed.length}* autre(s).`);
    }
    lines.push('', 'ℹ️ Le suivi commence au démarrage du bot et ne compte que les messages texte.');

    await context.reply(lines.join('\n'), listed.map((entry) => entry.mentionJid));
  }
}
