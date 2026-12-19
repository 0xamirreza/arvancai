import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { DomainNameSchema } from "../schemas/common.js";

export function registerTroubleshootTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_troubleshoots",
    {
      title: "List CDN troubleshoots",
      description:
        "List historical CDN troubleshoot runs for a domain. Returns diagnostic run entries and statuses. Use get_latest_troubleshoot when you only need the most recent check.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/troubleshoots`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "get_latest_troubleshoot",
    {
      title: "Get latest CDN troubleshoot",
      description:
        "Get the most recent CDN troubleshoot run for a domain. Returns diagnostic results without triggering a new check. If no recent run exists or it is stale, call create_troubleshoot.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/troubleshoots/latest`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "create_troubleshoot",
    {
      title: "Create CDN troubleshoot",
      description:
        "Start a new CDN diagnostic troubleshoot run for a domain. Triggers an asynchronous diagnostic check on ArvanCloud; defaults to sending an empty JSON body. Poll get_latest_troubleshoot or list_troubleshoots afterwards to inspect results.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        body: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("Optional JSON request body (omit or pass {} unless verified fields are required)"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, body }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/troubleshoots`,
          { method: "POST", body: body ?? {} },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
