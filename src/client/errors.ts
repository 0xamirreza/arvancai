export type ErrorClass =
  | "authentication"
  | "authorization"
  | "validation"
  | "not_found"
  | "conflict"
  | "rate_limit"
  | "server"
  | "network"
  | "timeout"
  | "malformed_response"
  | "read_only"
  | "unknown";

export class ArvanCloudError extends Error {
  readonly className: ErrorClass;
  readonly status?: number;
  readonly details?: unknown;
  readonly retryAfterMs?: number;

  constructor(
    className: ErrorClass,
    message: string,
    opts: { status?: number; details?: unknown; retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = "ArvanCloudError";
    this.className = className;
    this.status = opts.status;
    this.details = sanitizeDetails(opts.details);
    this.retryAfterMs = opts.retryAfterMs;
  }

  toJSON(): Record<string, unknown> {
    return {
      error: this.className,
      message: this.message,
      status: this.status,
      details: this.details,
      retryAfterMs: this.retryAfterMs,
    };
  }
}

const SENSITIVE_KEY_RE =
  /authorization|arvancloud[-_]?api[-_]?key|api[-_]?key|apikey|secret|token|password/i;

function redactValue(value: unknown, seen: WeakSet<object>): unknown {
  if (value == null || typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY_RE.test(k) ? "[redacted]" : redactValue(v, seen);
  }
  return out;
}

function sanitizeDetails(details: unknown): unknown {
  if (details == null) return details;
  try {
    if (typeof details === "string") {
      return details.replace(
        /(authorization|arvancloud-api-key|apikey)\s*[:=]\s*["']?[^\s"',}]+/gi,
        "$1: [redacted]",
      );
    }
    return redactValue(details, new WeakSet<object>());
  } catch {
    return "[unserializable]";
  }
}

export function classifyHttpStatus(status: number): ErrorClass {
  if (status === 401) return "authentication";
  if (status === 403) return "authorization";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 422 || status === 400) return "validation";
  if (status === 429) return "rate_limit";
  if (status >= 500) return "server";
  return "unknown";
}
