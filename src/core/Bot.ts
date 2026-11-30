import { Boom } from '@hapi/boom';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type ConnectionState,
  type WASocket,
} from '@whiskeysockets/baileys';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import qrcode from 'qrcode-terminal';
import type { BotConfig } from '../config.ts';
import { ActivityRepository } from '../database/ActivityRepository.ts';
import { BotRepository } from '../database/BotRepository.ts';
import type { BroadcastDraft } from '../database/BroadcastRepository.ts';
import { BroadcastRepository } from '../database/BroadcastRepository.ts';
import { GroupRepository } from '../database/GroupRepository.ts';
import { JsonStore } from '../database/JsonStore.ts';
import { GroupListener } from '../listeners/GroupListener.ts';
import { MessageListener } from '../listeners/MessageListener.ts';
import { AiService } from '../services/AiService.ts';
import { BroadcastService } from '../services/BroadcastService.ts';
import { CooldownService } from '../services/CooldownService.ts';
import { GroupService } from '../services/GroupService.ts';
import { HealthServer } from '../services/HealthServer.ts';
import { MediaService } from '../services/MediaService.ts';
import { PermissionService } from '../services/PermissionService.ts';
import { SpamGuard } from '../services/SpamGuard.ts';
import { WarningService } from '../services/WarningService.ts';
import { createLogger, type Logger } from '../utils/logger.ts';
import { registerCommands } from '../commands/index.ts';
import { CommandRegistry } from './CommandRegistry.ts';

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
  private pairingFailed = false;
  private pairingDisabled = false;
  private pairingResets = 0;
  private qrShown = false;
  private pairingTimer?: NodeJS.Timeout;
  private reconnectTimer?: NodeJS.Timeout;

  constructor(
    readonly config: BotConfig,
    private readonly logger: Logger,
  ) {
    this.groups = new GroupService(() => this.requireSocket(), logger.child({ scope: 'groups' }));

    const botStore = new JsonStore<{ settings: import('../database/BotRepository.ts').BotSettings }>(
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
      groups: Record<string, import('../database/GroupRepository.ts').GroupSettings>;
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
    if (this.config.pairingMode === 'code' && !this.config.pairingNumber) {
      this.logger.error(
        'PAIRING_MODE=code needs PAIRING_NUMBER (or OWNER_NUMBER / first OWNERS entry): falling back to QR.',
      );
    } else if (this.usesPairingCode) {
      this.logger.info(
        { number: this.config.pairingNumber, mode: this.config.pairingMode },
        'A pairing code will be requested when the socket opens',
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
    this.clearPairingTimer();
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
    this.pairingRequested = false;
    this.pairingFailed = false;
    this.qrShown = false;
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

    // Même enchaînement que REN-MDX : une seule demande, 4 s après la
    // création du socket, le temps que la connexion soit établie.
    if (this.usesPairingCode && !state.creds.registered) {
      this.logger.info(
        { number: this.config.pairingNumber, mode: this.config.pairingMode },
        'Pairing code mode: request in 4s, a notification is expected on the phone',
      );
      this.pairingTimer = setTimeout(() => {
        void this.requestPairingCode(socket);
      }, 4_000);
    }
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
      this.pairingFailed = false;
      this.pairingResets = 0;
      this.qrShown = false;
      this.clearPairingTimer();
      this.connected = true;
      this.logger.info({ user: socket.user?.id, name: socket.user?.name }, 'WhatsApp connected');
      return;
    }

    if (connection !== 'close') return;

    this.connected = false;
    this.clearPairingTimer();
    const registered = socket.authState.creds.registered;
    const pairingPending = this.pairingRequested;
    this.pairingRequested = false;
    this.qrShown = false;
    if (this.stopping) return;

    const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;

    // WhatsApp redémarre la session dès que le code saisi est accepté.
    if (statusCode === DisconnectReason.restartRequired) {
      this.logger.info('WhatsApp restarts the session with the new credentials');
      this.scheduleReconnect(1_000);
      return;
    }

    // Code demandé puis connexion refusée (401/428) : Baileys a rempli
    // `creds.me` sans que l'appareil soit lié, et WhatsApp rejette ce
    // demi-appairage à chaque tentative. REN supprime la session à la main ;
    // ici c'est fait automatiquement, puis un code neuf est demandé.
    const halfPaired =
      !registered &&
      pairingPending &&
      this.usesPairingCode &&
      (statusCode === DisconnectReason.loggedOut ||
        statusCode === DisconnectReason.connectionClosed);

    if (halfPaired) {
      if (this.pairingResets >= 2) {
        this.pairingDisabled = true;
        this.logger.warn('Pairing code refused repeatedly: falling back to the QR code');
      } else {
        this.pairingResets += 1;
        this.logger.warn(
          { statusCode, reset: this.pairingResets },
          'WhatsApp rejected the half-paired session: clearing it for a fresh code',
        );
      }
      await this.resetSession();
      this.scheduleReconnect(3_000);
      return;
    }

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

  private scheduleReconnect(fixedDelayMs?: number): void {
    if (!this.running || this.stopping) return;
    this.reconnectAttempts += 1;
    const delay =
      fixedDelayMs ?? Math.min(30_000, 1_000 * 2 ** Math.min(this.reconnectAttempts, 5));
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

  /** Vrai quand la connexion doit passer par un code d'appairage. */
  private get usesPairingCode(): boolean {
    return (
      !this.pairingDisabled &&
      this.config.pairingMode !== 'qr' &&
      Boolean(this.config.pairingNumber)
    );
  }

  /**
   * Affiche le QR code, ou déclenche l'envoi du code d'appairage.
   * Une fois la session enregistrée, plus rien n'est demandé.
   */
  private async presentCredentials(socket: WASocket, qr: string): Promise<void> {
    if (socket.authState.creds.registered) return;

    if (this.usesPairingCode && !this.pairingFailed) {
      // Le QR n'est ici qu'un signe de vie : la demande part au timer de 4 s.
      if (!this.pairingRequested) {
        this.logger.debug('QR event ignored: the pairing code request is pending');
      }
      return;
    }

    if (this.qrShown) return;
    this.qrShown = true;
    this.logger.info('Scan the QR code with WhatsApp > Linked devices.');
    qrcode.generate(qr, { small: true });
    this.logger.info({ qr }, 'QR code (raw string, for panels without TTY)');
  }

  /**
   * Demande un code d'appairage à WhatsApp (numéro au format international,
   * sans `+`). Le téléphone reçoit une notification ; à défaut, le code se
   * saisit via WhatsApp > Linked devices > Link with phone number.
   */
  private async requestPairingCode(socket: WASocket): Promise<void> {
    const number = this.config.pairingNumber;
    if (!number || this.pairingRequested || socket !== this.socket) return;
    if (socket.authState.creds.registered) return;
    this.pairingRequested = true;

    try {
      this.logger.info({ number }, 'Requesting a pairing code from WhatsApp');
      const code = await socket.requestPairingCode(number);
      const grouped = code.match(/.{1,4}/g)?.join('-') ?? code;
      this.logger.info('Pairing code generated');
      console.log(
        `\n📲 Pairing code for +${number}: ${grouped} (raw: ${code})\n` +
          '   Phone: WhatsApp > Linked devices > Link with phone number > type the code.\n' +
          '   No notification? Open Linked devices manually; the code expires quickly.\n',
      );
    } catch (error) {
      this.pairingFailed = true;
      this.logger.error({ error }, 'Pairing code request failed: the QR code will be printed');
    }
  }

  private clearPairingTimer(): void {
    if (this.pairingTimer) clearTimeout(this.pairingTimer);
    this.pairingTimer = undefined;
  }

  /** Supprime un demi-appairage (`creds.me` rempli, appareil non lié). */
  private async resetSession(): Promise<void> {
    this.pairingRequested = false;
    this.qrShown = false;
    try {
      await rm(this.config.sessionDir, { recursive: true, force: true });
      await mkdir(this.config.sessionDir, { recursive: true });
    } catch (error) {
      this.logger.warn({ error }, 'Could not clear the session folder');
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
