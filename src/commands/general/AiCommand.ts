import type { WAMessage } from '@whiskeysockets/baileys';
import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { MessageService } from '../../services/MessageService.ts';

export class AiCommand extends Command {
  readonly name = 'ai';
  readonly aliases = ['gpt', 'bot', 'ask'];
  readonly category = 'ai';
  readonly description = 'Ask the assistant a question (keeps a short per-chat memory)';
  readonly usage = '.ai <question>';
  readonly examples = ['.ai explain webhooks in one paragraph', '.ai reset'];
  override readonly cooldownMs = 4_000;

  async execute(context: CommandContext): Promise<void> {
    if (!context.ai.enabled) {
      throw new UserError(
        'The assistant is not configured. Set *LLM_API_KEY* (and optionally LLM_BASE_URL / LLM_MODEL).',
      );
    }

    const sub = context.args[0]?.toLowerCase();
    if (sub === 'reset' || sub === 'forget') {
      context.ai.forget(context.chatJid);
      await context.reply('🧠 Memory of this chat cleared.');
      return;
    }
    if (sub === 'budget' || sub === 'usage') {
      await context.reply(`🎟️ Remaining budget for today : *${context.ai.remainingTokens}* tokens.`);
      return;
    }

    const quoted = MessageService.quoted(context.message);
    const prompt =
      context.rawArgs.trim() ||
      (quoted
        ? MessageService.extractText({ key: context.key, message: quoted } as WAMessage).trim()
        : '');

    if (!prompt) {
      throw new UserError(`Ask something, for example *${context.prefix}ai what is a webhook?*`);
    }
    if (prompt.length > 2_000) {
      throw new UserError('Question too long (2000 characters max).');
    }

    await context.sock.sendPresenceUpdate('composing', context.chatJid);
    const answer = await context.ai.ask(context.chatJid, prompt);
    if (!answer) {
      throw new UserError('The assistant did not answer (budget reached or provider unavailable).');
    }
    await context.reply(answer);
  }
}
