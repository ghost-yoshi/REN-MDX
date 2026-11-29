import type { AiConfig } from '../config.ts';
import type { Logger } from '../utils/logger.ts';

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { total_tokens?: number };
  error?: { message?: string };
}

/**
 * Client minimal pour toute API compatible OpenAI (Z.ai/GLM, OpenAI, Groq,
 * Mistral, Ollama…). Aucun SDK : un seul fetch, donc aucune dépendance et un
 * changement de fournisseur se limite à LLM_BASE_URL / LLM_MODEL.
 */
export class AiService {
  private readonly history = new Map<string, ChatMessage[]>();
  private spentTokens = 0;
  private budgetDay = new Date().toISOString().slice(0, 10);

  constructor(
    private readonly config: AiConfig,
    private readonly logger: Logger,
  ) {}

  get enabled(): boolean {
    return Boolean(this.config.apiKey);
  }

  get remainingTokens(): number {
    this.rollBudget();
    return Math.max(0, this.config.dailyTokenBudget - this.spentTokens);
  }

  /** Envoie un message et renvoie la réponse texte, ou null en cas d'échec. */
  async ask(chatId: string, prompt: string): Promise<string | null> {
    if (!this.config.apiKey) return null;
    this.rollBudget();
    if (this.remainingTokens <= 0) {
      return null;
    }

    const messages: ChatMessage[] = [
      { role: 'system', content: this.config.systemPrompt },
      ...(this.history.get(chatId) ?? []),
      { role: 'user', content: prompt },
    ];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          messages,
          max_tokens: this.config.maxTokens,
          temperature: 0.6,
        }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => ({}))) as ChatCompletionResponse;
      if (!response.ok) {
        this.logger.warn(
          { status: response.status, error: payload.error?.message },
          'Requête IA refusée',
        );
        return null;
      }

      const answer = payload.choices?.[0]?.message?.content?.trim();
      if (!answer) return null;

      this.spentTokens += payload.usage?.total_tokens ?? Math.ceil((prompt.length + answer.length) / 4);
      this.remember(chatId, prompt, answer);
      return answer;
    } catch (error) {
      this.logger.warn({ error }, 'Requête IA impossible');
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  forget(chatId: string): void {
    this.history.delete(chatId);
  }

  private remember(chatId: string, prompt: string, answer: string): void {
    const previous = this.history.get(chatId) ?? [];
    const next: ChatMessage[] = [
      ...previous,
      { role: 'user' as const, content: prompt },
      { role: 'assistant' as const, content: answer },
    ].slice(-Math.max(2, this.config.historyMessages));
    this.history.set(chatId, next);
  }

  private rollBudget(): void {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.budgetDay) {
      this.budgetDay = today;
      this.spentTokens = 0;
    }
  }
}
