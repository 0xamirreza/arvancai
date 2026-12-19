import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";

const LogEntrySchema = z.object({
  logType: z.string().min(1).describe("Log source/stream type identifier (e.g. fluentbit, app)"),
  timestamp: z
    .string()
    .optional()
    .describe("Optional RFC3339 UTC timestamp; omit to let ArvanCloud assign the ingestion time"),
  severity: z.string().optional().describe("Optional log severity level (e.g. INFO, WARN, ERROR)"),
  resource: z
    .object({
      type: z.string().min(1).describe("Resource type label (e.g. general)"),
    })
    .optional()
    .describe("Optional resource metadata object, e.g. { \"type\": \"general\" }"),
  payload: z.record(z.string(), z.unknown()).describe("Structured JSON log payload object"),
});

/**
 * CloudLogs write — documented by official Fluent Bit output plugin (ArvanCloud).
 * POST https://napi.arvancloud.ir/logging/v1/entries/write
 * https://github.com/fluent/fluent-bit/pull/11095
 *
 * Management of spaces/sinks remains Terraform-only (no public OpenAPI on portal).
 */
export function registerCloudLogsTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "write_cloud_logs",
    {
      title: "Write CloudLogs entries",
      description:
        "Ingest one or more structured log entries into ArvanCloud CloudLogs (/logging/v1/entries/write). Appends logs immediately using Machine User Apikey auth; this tool writes log data only and does not manage spaces, sinks, or forwarders (use bridged logs_* tools for management).",
      inputSchema: z.object({
        logs: z
          .array(LogEntrySchema)
          .min(1)
          .describe("Non-empty array of structured log entries to ingest"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ logs }) => {
      try {
        const body = {
          logs: logs.map((entry) => {
            const row: Record<string, unknown> = {
              logType: entry.logType,
              payload: entry.payload,
            };
            if (entry.timestamp !== undefined) row.timestamp = entry.timestamp;
            if (entry.severity !== undefined) row.severity = entry.severity;
            if (entry.resource !== undefined) row.resource = entry.resource;
            return row;
          }),
        };
        return toolResult(
          await ctx.client.loggingRequest("entries/write", {
            method: "POST",
            body,
          }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
