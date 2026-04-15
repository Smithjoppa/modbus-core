export interface ModbusLogger {
  error(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  info(message: string, ...args: unknown[]): void
  debug(message: string, ...args: unknown[]): void
  verbose?(message: string, ...args: unknown[]): void
}

export const noopLogger: ModbusLogger = {
  error: () => undefined,
  warn: () => undefined,
  info: () => undefined,
  debug: () => undefined,
  verbose: () => undefined,
}

export function createPrefixedLogger(logger: ModbusLogger = noopLogger, scope: string): ModbusLogger {
  return {
    error(message: string, ...args: unknown[]) {
      logger.error(`[${scope}] ${message}`, ...args)
    },
    warn(message: string, ...args: unknown[]) {
      logger.warn(`[${scope}] ${message}`, ...args)
    },
    info(message: string, ...args: unknown[]) {
      logger.info(`[${scope}] ${message}`, ...args)
    },
    debug(message: string, ...args: unknown[]) {
      logger.debug(`[${scope}] ${message}`, ...args)
    },
    verbose(message: string, ...args: unknown[]) {
      if (logger.verbose) {
        logger.verbose(`[${scope}] ${message}`, ...args)
        return
      }
      logger.debug(`[${scope}] ${message}`, ...args)
    },
  }
}
