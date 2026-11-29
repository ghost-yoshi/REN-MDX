import pino, { type Logger as PinoLogger } from 'pino';
import { config } from '../config.ts';

export type Logger = PinoLogger;

export const rootLogger: Logger = pino({
  level: config.logLevel,
  base: { bot: config.botName },
  timestamp: pino.stdTimeFunctions.isoTime,
});

/** Crée un journal préfixé par le module appelant. */
export const createLogger = (scope: string): Logger => rootLogger.child({ scope });
