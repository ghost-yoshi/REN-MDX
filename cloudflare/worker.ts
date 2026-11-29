import { Container, getContainer } from '@cloudflare/containers';

/**
 * Cloudflare Workers ne peuvent pas exécuter Baileys (TCP + système de
 * fichiers + processus long). Ce Worker se contente donc de garder un
 * conteneur Cloudflare (image construite depuis le Dockerfile) en vie et de
 * relayer les requêtes HTTP vers son serveur de santé.
 */
interface Env {
  BOT: DurableObjectNamespace<WaBot>;
  BOT_NAME: string;
  OWNERS: string;
  PREFIX?: string;
  PAIRING_NUMBER?: string;
  PAIRING_MODE?: string;
}

export class WaBot extends Container<Env> {
  defaultPort = 3000;
  sleepAfter = '30m';
  enableInternet = true;

  constructor(ctx: DurableObjectState<Env>, env: Env) {
    super(ctx, env);
    // Les secrets/variables du Worker sont injectés dans le conteneur au démarrage.
    this.envVars = {
      BOT_NAME: env.BOT_NAME,
      OWNERS: env.OWNERS,
      PREFIX: env.PREFIX ?? '.',
      PAIRING_NUMBER: env.PAIRING_NUMBER ?? '',
      PAIRING_MODE: env.PAIRING_MODE ?? 'auto',
      PORT: '3000',
      DATA_DIR: '/data',
      SESSION_DIR: '/data/sessions',
    };
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '/health') {
      const container = getContainer(env.BOT);
      return container.fetch(request);
    }
    return new Response(
      JSON.stringify({
        service: 'sentinelle-wa-bot',
        message: 'WhatsApp bot running in a Cloudflare container. Use /health.',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  },
};
