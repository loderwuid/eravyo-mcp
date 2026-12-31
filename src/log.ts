const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const BEARER = /bearer\s+[A-Za-z0-9._\-+=/]+/gi;
const LONG_TOKEN = /\b[A-Za-z0-9_\-]{24,}\b/g;
const POSTAL = /\b\d{5}\b/g;

export interface Logger {
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

export function createLogger(write: (line: string) => void = defaultWrite): Logger {
  return {
    info: (event, fields) => write(format("info", event, fields)),
    warn: (event, fields) => write(format("warn", event, fields)),
    error: (event, fields) => write(format("error", event, fields)),
  };
}

export function redact(value: unknown): unknown {
  if (typeof value === "string") {
    return redactText(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item));
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      if (isSensitiveKey(key)) {
        out[key] = "[redacted]";
        continue;
      }
      out[key] = redact(nested);
    }
    return out;
  }
  return value;
}

export function redactText(text: string): string {
  return text
    .replace(EMAIL, "[redacted-email]")
    .replace(BEARER, "Bearer [redacted]")
    .replace(POSTAL, "[redacted-plz]")
    .replace(LONG_TOKEN, "[redacted-token]");
}

function format(level: string, event: string, fields?: Record<string, unknown>): string {
  return JSON.stringify({
    level,
    event,
    ts: new Date().toISOString(),
    ...(fields ? (redact(fields) as Record<string, unknown>) : {}),
  });
}

function isSensitiveKey(key: string): boolean {
  return /token|secret|password|authorization|api[_-]?key|cookie|email|serial|address|plant/i.test(key);
}

function defaultWrite(line: string): void {
  process.stdout.write(`${line}\n`);
}
