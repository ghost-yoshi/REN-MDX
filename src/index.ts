import { config } from './config.ts';
import { Bot } from './core/Bot.ts';
import { createLogger } from './utils/logger.ts';

const logger = createLogger('main');
const bot = new Bot(config, logger);

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (error) => {
  logger.error({ error }, 'Uncaught exception');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    logger.info({ signal }, 'Shutdown requested');
    void bot.stop().finally(() => process.exit(0));
  });
}

void bot.start().catch((error) => {
  logger.fatal({ error }, 'Startup failed');
  process.exitCode = 1;
});
