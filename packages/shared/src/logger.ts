export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/**
 * Logger structuré avec filtrage par niveau (les traces `debug` sont désactivées en production par défaut).
 */
export class Logger {
  readonly #minPriority: number;
  readonly #scope: string;

  constructor(scope: string, level: LogLevel = "info") {
    this.#scope = scope;
    this.#minPriority = LEVEL_PRIORITY[level];
  }

  child(subScope: string): Logger {
    const levelEntry =
      (Object.entries(LEVEL_PRIORITY).find(([, p]) => p === this.#minPriority)?.[0] ??
        "info") as LogLevel;
    return new Logger(`${this.#scope}:${subScope}`, levelEntry);
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    this.#write("debug", message, meta);
  }

  info(message: string, meta?: Record<string, unknown>): void {
    this.#write("info", message, meta);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    this.#write("warn", message, meta);
  }

  error(message: string, meta?: Record<string, unknown>): void {
    this.#write("error", message, meta);
  }

  #write(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    if (LEVEL_PRIORITY[level] < this.#minPriority) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      scope: this.#scope,
      msg: message,
      ...(meta ? { meta } : {}),
    };
    const serialized = JSON.stringify(entry);
    if (level === "error" || level === "warn") {
      console.error(serialized);
    } else {
      console.log(serialized);
    }
  }
}
