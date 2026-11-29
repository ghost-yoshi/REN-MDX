import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { displayJid } from '../../utils/jid.ts';
import { renderPresence } from '../../utils/presence.ts';
import { truncate } from '../../utils/text.ts';

export class WelcomeCommand extends Command {
  readonly name = 'welcome';
  readonly aliases = ['bienvenue'];
  readonly category = 'group';
  override readonly scope = 'group';
  override readonly groupAdminOnly = true;
  readonly description = 'Configure welcome and goodbye messages';
  readonly usage = '.welcome [on|off|text <message>|goodbye on|off|goodbye-text <message>|preview]';
  readonly examples = [
    '.welcome on',
    '.welcome text Welcome {utilisateur} to {groupe}!',
    '.welcome goodbye on',
    '.welcome preview',
  ];

  async execute(context: CommandContext): Promise<void> {
    const sub = context.args[0]?.toLowerCase();
    const settings = await context.groupRepo.settings(context.chatJid);

    if (!sub) {
      await context.reply(
        `👋 *Bienvenue* : ${settings.welcome.enabled ? 'activée ✅' : 'désactivée ❌'}\n` +
          `👋 *Adieu* : ${settings.goodbye.enabled ? 'activé ✅' : 'désactivé ❌'}\n\n` +
          `*Message de bienvenue :*\n${truncate(settings.welcome.message, 300)}\n\n` +
          `Variables : {utilisateur}, {nom}, {groupe}, {membres}`,
      );
      return;
    }

    switch (sub) {
      case 'on':
      case 'off': {
        const enabled = sub === 'on';
        await context.groupRepo.update(context.chatJid, (current) => {
          current.welcome.enabled = enabled;
        });
        await context.reply(enabled ? '✅ Messages de bienvenue activés.' : '❌ Messages de bienvenue désactivés.');
        return;
      }
      case 'adieu':
      case 'goodbye': {
        const mode = context.args[1]?.toLowerCase();
        if (mode !== 'on' && mode !== 'off') {
          throw new UserError('Utilisez *.bienvenue adieu on* ou *.bienvenue adieu off*.');
        }
        const enabled = mode === 'on';
        await context.groupRepo.update(context.chatJid, (current) => {
          current.goodbye.enabled = enabled;
        });
        await context.reply(enabled ? '✅ Messages de départ activés.' : '❌ Messages de départ désactivés.');
        return;
      }
      case 'texte':
      case 'text':
      case 'message': {
        const message = context.args.slice(1).join(' ').trim();
        if (!message) {
          throw new UserError('Indiquez le message après *.bienvenue texte*.');
        }
        if (message.length > 1_000) {
          throw new UserError('Le message est trop long (1 000 caractères maximum).');
        }
        await context.groupRepo.update(context.chatJid, (current) => {
          current.welcome.message = message;
        });
        await context.reply(`✅ Message de bienvenue enregistré :\n\n${truncate(message, 500)}`);
        return;
      }
      case 'texte-adieu':
      case 'goodbye-text':
      case 'message-adieu': {
        const message = context.args.slice(1).join(' ').trim();
        if (!message) {
          throw new UserError('Indiquez le message après *.bienvenue texte-adieu*.');
        }
        await context.groupRepo.update(context.chatJid, (current) => {
          current.goodbye.message = message;
        });
        await context.reply(`✅ Message de départ enregistré :\n\n${truncate(message, 500)}`);
        return;
      }
      case 'apercu':
      case 'aperçu':
      case 'preview': {
        const metadata = await context.groups.metadata(context.chatJid);
        const rendered = renderPresence(settings.welcome.message, {
          userJid: context.senderJid,
          userName: context.pushName?.trim() || displayJid(context.senderJid),
          groupName: metadata.subject || 'ce groupe',
          memberCount: metadata.participants.length,
        });
        await context.reply(`👁️ *Aperçu :*\n\n${rendered.text}`, rendered.mentions);
        return;
      }
      default:
        throw new UserError(
          `Sub-commands: *${context.prefix}welcome on*, *${context.prefix}welcome off*, ` +
            `*${context.prefix}welcome text <message>*, *${context.prefix}welcome goodbye on|off*, ` +
            `*${context.prefix}welcome goodbye-text <message>*, *${context.prefix}welcome preview*.`,
        );
    }
  }
}
