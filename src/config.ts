import 'dotenv/config';
import path from 'node:path';

const asBool = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined || value.trim() === '') return fallback;
  return /^(1|true|oui|yes|on)$/i.test(value.trim());
};

const asInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const asList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((entry) => entry.replace(/\D/g, ''))
    .filter((entry) => entry.length > 0);

const asDigits = (value: string | undefined): string | null => {
  const digits = (value ?? '').replace(/\D/g, '');
  return digits.length > 0 ? digits : null;
};

const asUrl = (value: string | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed.replace(/\/+$/, '') : null;
};

export interface BroadcastConfig {
  /** Délai minimal entre deux destinataires. */
  minDelayMs: number;
  /** Délai maximal entre deux destinataires. */
  maxDelayMs: number;
  /** Nombre d'envois avant une pause plus longue. */
  pauseEvery: number;
  pauseMinMs: number;
  pauseMaxMs: number;
  /** Plafond de destinataires par diffusion. */
  maxRecipients: number;
  /** Vérifie que le numéro possède un compte WhatsApp avant l'envoi. */
  verifyNumbers: boolean;
  /** Mode test : rien n'est réellement envoyé. */
  dryRun: boolean;
  /** Fréquence des rapports de progression envoyés à l'auteur. */
  progressEvery: number;
  /** Durée de validité d'un brouillon de diffusion. */
  draftTtlMs: number;
  /** Intervalle minimal entre deux diffusions dans un même groupe. */
  cooldownMs: number;
}

export interface AiConfig {
  /** Base URL d'une API compatible OpenAI (sans /chat/completions). */
  baseUrl: string;
  /** Clé API ; sans clé la commande IA reste désactivée. */
  apiKey: string | null;
  model: string;
  maxTokens: number;
  /** Consommation de tokens par jour, toutes discussions confondues. */
  dailyTokenBudget: number;
  /** Messages d'historique conservés par discussion. */
  historyMessages: number;
  systemPrompt: string;
  timeoutMs: number;
}

export interface ExternalApiConfig {
  /** Endpoint de résolution TikTok (défaut : tikwm.com). */
  tiktok: string;
  /** Endpoint de capture d'écran (défaut : image.thum.io). */
  screenshot: string;
  /** Endpoint d'hébergement de fichier (défaut : catbox.moe). */
  upload: string;
  enabled: boolean;
}

/** Comment la session est liée : QR code, code d'appairage, ou automatique. */
export type PairingMode = 'auto' | 'qr' | 'code';

export interface BotConfig {
  botName: string;
  prefix: string;
  owners: string[];
  sessionDir: string;
  dataDir: string;
  logLevel: string;
  /** Numéro qui reçoit le code d'appairage (PAIRING_NUMBER, sinon OWNER_NUMBER, sinon premier OWNERS). */
  pairingNumber: string | null;
  /** `auto` : code si un numéro est disponible, sinon QR. */
  pairingMode: PairingMode;
  commandCooldownMs: number;
  warnings: {
    limit: number;
    autoKick: boolean;
  };
  antilinkDefault: boolean;
  broadcast: BroadcastConfig;
  ai: AiConfig;
  apis: ExternalApiConfig;
  /** Port d'un petit serveur HTTP de santé (panneaux d'hébergement, Cloudflare). */
  port: number | null;
  /** Nombre de messages avant de considérer un membre comme spammeur. */
  antispamWindowMs: number;
  antispamMaxMessages: number;
}

const owners = asList(process.env.OWNERS);
const rawPairingMode = (process.env.PAIRING_MODE ?? 'auto').trim().toLowerCase();
const pairingMode: PairingMode =
  rawPairingMode === 'qr' || rawPairingMode === 'code' ? rawPairingMode : 'auto';

export const config: BotConfig = {
  botName: process.env.BOT_NAME?.trim() || 'Sentinelle',
  prefix: process.env.PREFIX?.trim() || '.',
  owners,
  sessionDir: path.resolve(process.env.SESSION_DIR?.trim() || 'sessions'),
  dataDir: path.resolve(process.env.DATA_DIR?.trim() || 'data'),
  logLevel: process.env.LOG_LEVEL?.trim() || 'info',
  pairingNumber:
    asDigits(process.env.PAIRING_NUMBER) ??
    asDigits(process.env.OWNER_NUMBER) ??
    owners[0] ??
    null,
  pairingMode,
  commandCooldownMs: asInt(process.env.COMMAND_COOLDOWN_MS, 2_500),
  warnings: {
    limit: asInt(process.env.WARN_LIMIT, 3),
    autoKick: asBool(process.env.WARN_AUTO_KICK, true),
  },
  antilinkDefault: asBool(process.env.ANTILINK_DEFAULT, false),
  broadcast: {
    minDelayMs: asInt(process.env.BROADCAST_MIN_DELAY_MS, 4_000),
    maxDelayMs: asInt(process.env.BROADCAST_MAX_DELAY_MS, 9_000),
    pauseEvery: asInt(process.env.BROADCAST_PAUSE_EVERY, 25),
    pauseMinMs: asInt(process.env.BROADCAST_PAUSE_MIN_MS, 15_000),
    pauseMaxMs: asInt(process.env.BROADCAST_PAUSE_MAX_MS, 30_000),
    maxRecipients: asInt(process.env.BROADCAST_MAX_RECIPIENTS, 1_000),
    verifyNumbers: asBool(process.env.BROADCAST_VERIFY_NUMBERS, true),
    dryRun: asBool(process.env.BROADCAST_DRY_RUN, false),
    progressEvery: asInt(process.env.BROADCAST_PROGRESS_EVERY, 25),
    draftTtlMs: asInt(process.env.BROADCAST_DRAFT_TTL_MS, 10 * 60_000),
    cooldownMs: asInt(process.env.BROADCAST_COOLDOWN_MS, 10 * 60_000),
  },
  ai: {
    baseUrl: asUrl(process.env.LLM_BASE_URL) ?? 'https://api.z.ai/api/paas/v4',
    apiKey: process.env.LLM_API_KEY?.trim() || null,
    model: process.env.LLM_MODEL?.trim() || 'glm-4-flash',
    maxTokens: asInt(process.env.LLM_MAX_TOKENS, 300),
    dailyTokenBudget: asInt(process.env.LLM_DAILY_TOKEN_BUDGET, 60_000),
    historyMessages: asInt(process.env.LLM_HISTORY_MESSAGES, 6),
    systemPrompt:
      process.env.LLM_SYSTEM_PROMPT?.trim() ||
      'You are a concise WhatsApp assistant. Answer in the language of the user, in plain text, ' +
        'without markdown headings. Keep answers under 120 words unless asked for more.',
    timeoutMs: asInt(process.env.LLM_TIMEOUT_MS, 30_000),
  },
  apis: {
    tiktok: asUrl(process.env.TIKTOK_API_URL) ?? 'https://www.tikwm.com/api',
    screenshot: asUrl(process.env.SSWEB_API_URL) ?? 'https://image.thum.io/get/width/1280/crop/900',
    upload: asUrl(process.env.UPLOAD_API_URL) ?? 'https://catbox.moe/user/api.php',
    enabled: asBool(process.env.EXTERNAL_APIS_ENABLED, true),
  },
  port: process.env.PORT ? asInt(process.env.PORT, 3000) : null,
  antispamWindowMs: asInt(process.env.ANTISPAM_WINDOW_MS, 10_000),
  antispamMaxMessages: asInt(process.env.ANTISPAM_MAX_MESSAGES, 8),
};

if (config.broadcast.maxDelayMs < config.broadcast.minDelayMs) {
  config.broadcast.maxDelayMs = config.broadcast.minDelayMs;
}

if (!config.prefix) config.prefix = '.';
