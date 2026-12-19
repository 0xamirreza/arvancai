import type { ArvanCloudClient } from "../client/arvancloud-client.js";
import { ArvanCloudError } from "../client/errors.js";

export function toolResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function toolError(err: unknown) {
  if (err instanceof ArvanCloudError) {
    return {
      isError: true as const,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(err.toJSON(), null, 2),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: JSON.stringify({ error: "unknown", message }, null, 2) }],
  };
}

export type ToolContext = {
  client: ArvanCloudClient;
};

/** Block S3 / non-HTTP writers when ARVANCLOUD_READ_ONLY=1. */
export function assertWritable(client: { readOnly: boolean }): void {
  if (client.readOnly) {
    throw new ArvanCloudError(
      "read_only",
      "ARVANCLOUD_READ_ONLY=1 blocks mutating operations. Unset the env to allow writes.",
    );
  }
}

const WRITE_VERBS =
  "create|update|delete|set|write|purge|remove|put|post|patch|deploy|undeploy|enable|disable|import|add|run|execute|exec|apply|start|stop|restart|reboot|power|trigger|reprioritize|attach|detach|assign|unassign|revoke|rotate|reset|restore|migrate|scale|upload|send|modify|replace|upsert";
const WRITE_PREFIX_RE = new RegExp(`^(${WRITE_VERBS})($|[_-])`, "i");
const WRITE_SUFFIX_RE = new RegExp(`[_-](${WRITE_VERBS})$`, "i");
const WRITE_INFIX_RE = new RegExp(`[_-](${WRITE_VERBS})[_-]`, "i");

/** Heuristic: bridged official tools that look write-like under read-only mode. */
export function isLikelyWriteToolName(name: string): boolean {
  return (
    WRITE_PREFIX_RE.test(name) ||
    WRITE_SUFFIX_RE.test(name) ||
    WRITE_INFIX_RE.test(name)
  );
}
