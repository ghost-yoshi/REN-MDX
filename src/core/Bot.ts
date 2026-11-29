import { Boom } from '@hapi/boom';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type ConnectionState,
  type WASocket,
} from '@whiskeysockets/baileys';
import path from 'node:path';
import qrcode from 'qrcode-terminal';
import type { BotConfig } from '../config';
import { ActivityRepository } from '../database/ActivityRepository';
import { BotRepository } from '../database/BotRepository';
import type { BroadcastDraft } from '../database/BroadcastRepository';
import { BroadcastRepository } from '../database/BroadcastRepository';
import { GroupRepository } from '../database/GroupRepository';
import { JsonStore } from '../database/JsonStore';
import { GroupListener } from '../listeners/GroupListener';
import { MessageListener } from '../listeners/MessageListener';
import { AiService } from '../services/AiService';
import { BroadcastService } from '../services/BroadcastService';
import { CooldownService } from '../services/CooldownService';
import { GroupService } from '../services/GroupService';
import { HealthServer } from '../services/HealthServer';
import { MediaService } from '../services/MediaService';
import { PermissionService } from '../services/PermissionService';
import { SpamGuard } from '../services/SpamGuard';
import { WarningService } from '../services/WarningService';
import { sleep } from '../utils/delay';
import { createLogger, type Logger } from '../utils/logger';
import { registerCommands } from '../commands';
import { CommandRegistry } from './CommandRegistry';

/** Assemble l'application : dépôts, services, commandes, écouteurs et connexion. */
export class Bot {
  readonly groups: GroupService;
  readonly permissions: PermissionService;
  readonly cooldowns = new CooldownService();
  readonly warnings: WarningService;
  readonly broadcast: BroadcastService;
  readonly registry: CommandRegistry;
  readonly media = new MediaService();
  readonly ai: AiService;

  private readonly groupRepo: GroupRepository;
  private readonly botRepo: BotRepository;
  private readonly activityRepo: ActivityRepository;
  private readonly broadcastRepo: BroadcastRepository;
  private readonly messageListener: MessageListener;
  private readonly groupListener: GroupListener;
  private readonly health?: HealthServer;
  private readonly startedAt = Date.now();

  private socket?: WASocket;
  private running = false;
  private stopping = false;
  private connected = false;
  private reconnectAttempts = 0;
  private pairingRequested = false;
  private reconnectTimer?: NodeJS.Timeout;

  constructor(
    readonly config: BotConfig,
    private readonly logger: Logger,
  ) {
    this.groups = new GroupService(() => this.requireSocket(), logger.child({ scope: 'groups' }));

    const botStore = new JsonStore<{ settings: import('../database/BotRepository').BotSettings }>(
      path.join(config.dataDir, 'bot.json'),
      () => ({
        settings: {
          prefix: config.prefix,
          mode: 'public',
          sudo: [],
          botName: config.botName,
          autotyping: false,
          autorecord: false,
          autostatusview: false,
          autostatusreact: null,
        },
      }),
      logger,
    );
    this.botRepo = new BotRepository(botStore, config);
    this.permissions = new PermissionService(config, this.groups, this.botRepo);

    const groupStore = new JsonStore<{
      groups: Record<string, import('../database/GroupRepository').GroupSettings>;
    }>(path.join(config.dataDir, 'groups.json'), () => ({ groups: {} }), logger);
    this.groupRepo = new GroupRepository(groupStore, config.antilinkDefault);

    const activityStore = new JsonStore<{
      lastSeen: Record<string, Record<string, number>>;
    }>(path.join(config.dataDir, 'activity.json'), () => ({ lastSeen: {} }), logger);
    this.activityRepo = new ActivityRepository(activityStore);

    const broadcastStore = new JsonStore<{
      drafts: Record<string, BroadcastDraft>;
      history: BroadcastDraft[];
    }>(path.join(config.dataDir, 'broadcasts.json'), () => ({ drafts: {}, history: [] }), logger);
    this.broadcastRepo = new BroadcastRepository(broadcastStore);

    this.ai = new AiService(config.ai, logger.child({ scope: 'ai' }));

    this.warnings = new WarningService(
      () => this.requireSocket(),
      this.groupRepo,
      this.groups,
      config,
      logger.child({ scope: 'warnings' }),
    );
    this.broadcast = new BroadcastService(
      () => this.requireSocket(),
      config,
      logger.child({ scope: 'broadcast' }),
      this.groups,
      this.broadcastRepo,
    );

    this.registry = new CommandRegistry({
      config,
      logger: logger.child({ scope: 'commands' }),
      socket: () => this.requireSocket(),
      groups: this.groups,
      permissions: this.permissions,
      warnings: this.warnings,
      broadcast: this.broadcast,
      cooldowns: this.cooldowns,
      groupRepo: this.groupRepo,
      botRepo: this.botRepo,
      activityRepo: this.activityRepo,
      broadcastRepo: this.broadcastRepo,
      media: this.media,
      ai: this.ai,
    });
    registerCommands(this.registry);

    this.messageListener = new MessageListener({
      registry: this.registry,
      permissions: this.permissions,
      groups: this.groups,
      groupRepo: this.groupRepo,
      botRepo: this.botRepo,
      activity: this.activityRepo,
      warnings: this.warnings,
      spam: new SpamGuard(config.antispamWindowMs, config.antispamMaxMessages),
      logger: logger.child({ scope: 'messages' }),
      getSocket: () => this.requireSocket(),
    });
    this.groupListener = new GroupListener({
      groups: this.groups,
      groupRepo: this.groupRepo,
      permissions: this.permissions,
      logger: logger.child({ scope: 'presence' }),
      getSocket: () => this.requireSocket(),
    });

    if (config.port) {
      this.health = new HealthServer(
        config.port,
        () => ({
          connected: this.connected,
          prefix: this.registry.prefix,
          commands: this.registry.size,
          startedAt: this.startedAt,
        }),
        logger.child({ scope: 'health' }),
      );
    }
  }

  async start(): Promise<void> {
    this.running = true;
    await this.botRepo.load();
    await this.broadcastRepo.resetStale();
    this.health?.start();

    this.logger.info(
      { prefix: this.registry.prefix, commands: this.registry.size, mode: this.botRepo.get().mode },
      'Bot starting',
    );
    if (this.config.owners.length === 0) {
      this.logger.warn(
        'No owner configured (OWNERS). Owner commands and cross-group broadcasts stay locked.',
      );
    }
    if (!this.media.available) {
      this.logger.warn(
        'Optional dependency "sharp" is missing: sticker and text-effect commands are disabled.',
      );
    }
    if (!this.ai.enabled) {
      this.logger.warn('No LLM_API_KEY set: the .ai command stays disabled.');
    }

    try {
      await this.connect();
    } catch (error) {
      this.logger.error({ error }, 'Initial connection failed');
      this.scheduleReconnect();
    }
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.running = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    try {
      this.socket?.end(undefined);
    } catch (error) {
      this.logger.debug({ error }, 'Socket close');
    }
    await this.health?.stop();
    this.logger.info('Bot stopped');
  }

  private async connect(): Promise<void> {
    const { state, saveCreds } = await useMultiFileAuthState(this.config.sessionDir);
    const { version, isLatest } = await fetchLatestBaileysVersion();
    this.logger.info({ version, isLatest }, 'WhatsApp Web version');

    const socket = makeWASocket({
      version,
      logger: this.logger.child({ scope: 'baileys' }),
      browser: Browsers.ubuntu('Chrome'),
      auth: state,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      getMessage: async () => undefined,
      cachedGroupMetadata: async (jid: string) => {
        try {
          return await this.groups.metadata(jid);
        } catch {
          return undefined;
        }
      },
    });

    this.socket = socket;
    socket.ev.on('creds.update', saveCreds);
    socket.ev.on('connection.update', (update) => {
      void this.handleConnectionUpdate(socket, update);
    });
    this.messageListener.register(socket);
    this.groupListener.register(socket);
  }

  private async handleConnectionUpdate(
    socket: WASocket,
    update: Partial<ConnectionState>,
  ): Promise<void> {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      await this.presentCredentials(socket, qr);
    }

    if (connection === 'open') {
      this.reconnectAttempts = 0;
      this.pairingRequested = false;
      this.connected = true;
      this.logger.info({ user: socket.user?.id, name: socket.user?.name }, 'WhatsApp connected');
      return;
    }

    if (connection === 'close') this.connected = false;
    if (connection !== 'close') return;
    if (this.stopping) return;

    const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
    if (statusCode === DisconnectReason.loggedOut) {
      this.running = false;
      this.logger.error(
        'Session revoked from the phone. Delete the session folder, then connect again.',
      );
      return;
    }

    this.logger.warn({ statusCode }, 'Connection lost');
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (!this.running || this.stopping) return;
    this.reconnectAttempts += 1;
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(this.reconnectAttempts, 5));
    this.logger.warn({ attempt: this.reconnectAttempts, delayMs: delay }, 'Reconnect scheduled');
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (!this.running || this.stopping) return;
      void this.connect().catch((error) => {
        this.logger.error({ error }, 'Reconnect attempt failed');
        this.scheduleReconnect();
      });
    }, delay);
  }

  /**
   * Affiche le QR code, ou le code d'appairage si PAIRING_NUMBER est défini.
   * Sur un hébergeur sans terminal interactif, le QR est aussi écrit dans les
   * journaux (LOG_LEVEL=info) pour être scanné depuis le panneau.
   */
  private async presentCredentials(socket: WASocket, qr: string): Promise<void> {
    if (!this.config.pairingNumber || socket.authState.creds.registered) {
      this.logger.info('Scan the QR code with WhatsApp > Linked devices.');
      qrcode.generate(qr, { small: true });
      this.logger.info({ qr }, 'QR code (raw string, for panels without TTY)');
      return;
    }

    if (this.pairingRequested) return;
    this.pairingRequested = true;
    try {
      await sleep(2_000);
      const code = await socket.requestPairingCode(this.config.pairingNumber);
      this.logger.info('Pairing code generated.');
      console.log(
        `\n📲 Pairing code for +${this.config.pairingNumber}: ${code}\n` +
          'WhatsApp > Linked devices > Link with phone number.\n',
      );
    } catch (error) {
      this.pairingRequested = false;
      this.logger.error({ error }, 'Pairing code request failed');
    }
  }

  private requireSocket(): WASocket {
    if (!this.socket) {
      throw new Error('WhatsApp socket not initialised.');
    }
    return this.socket;
  }
}

export { createLogger };
