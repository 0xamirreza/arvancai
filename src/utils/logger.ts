export type LogLevel = "error" | "warn" | "info" | "debug";

const LEVELS: Record<LogLevel, number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

function currentLevel(): LogLevel {
  const raw = (process.env.ARVANCLOUD_LOG_LEVEL ?? "info").toLowerCase();
  if (raw === "error" || raw === "warn" || raw === "info" || raw === "debug") {
    return raw;
  }
  return "info";
}

const SENSITIVE_KEY_RE =
  /authorization|arvancloud[-_]?api[-_]?key|api[-_]?key|apikey|secret|token|password/i;

function redact(value: unknown, seen: WeakSet<object>): unknown {
  if (value == null || typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY_RE.test(k) ? "[redacted]" : redact(v, seen);
  }
  return out;
}

/** Structured stderr logging — never write to stdout (MCP stdio). Never log secrets. */
export function log(
  level: LogLevel,
  message: string,
  fields: Record<string, unknown> = {},
): void {
  if (LEVELS[level] > LEVELS[currentLevel()]) return;
  const safe = redact(fields, new WeakSet<object>()) as Record<string, unknown>;
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      msg: message,
      ...safe,
    }),
  );
}
