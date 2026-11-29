import { createServer, type Server } from 'node:http';
import type { Logger } from '../utils/logger.ts';

export interface HealthState {
  connected: boolean;
  prefix: string;
  commands: number;
  startedAt: number;
}

/**
 * Petit serveur HTTP de santé.
 * Utile aux panneaux d'hébergement (Katabump, Bot-Hosting) et aux conteneurs
 * Cloudflare, qui attendent un port ouvert pour considérer l'application saine.
 */
export class HealthServer {
  private server?: Server;

  constructor(
    private readonly port: number,
    private readonly state: () => HealthState,
    private readonly logger: Logger,
  ) {}

  start(): void {
    if (this.server) return;
    this.server = createServer((request, response) => {
      const url = request.url ?? '/';
      if (url !== '/' && url !== '/health' && url !== '/healthz') {
        response.writeHead(404, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: 'not found' }));
        return;
      }
      const snapshot = this.state();
      const body = {
        status: snapshot.connected ? 'ok' : 'starting',
        uptimeSeconds: Math.round((Date.now() - snapshot.startedAt) / 1_000),
        prefix: snapshot.prefix,
        commands: snapshot.commands,
        connected: snapshot.connected,
      };
      response.writeHead(snapshot.connected ? 200 : 503, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      });
      response.end(JSON.stringify(body));
    });

    this.server.on('error', (error) => {
      this.logger.warn({ error, port: this.port }, 'Serveur de santé indisponible');
    });
    this.server.listen(this.port, '0.0.0.0', () => {
      this.logger.info({ port: this.port }, 'Serveur de santé démarré');
    });
  }

  stop(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    if (!server) return Promise.resolve();
    return new Promise((resolve) => server.close(() => resolve()));
  }
}
