import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { DomainNameSchema } from "../schemas/common.js";

export function registerSslTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "get_ssl_settings",
    {
      title: "Get SSL/HTTPS settings",
      description:
        "Get SSL, HTTPS redirect, TLS version, and HSTS settings for a CDN domain. Returns the current edge TLS configuration. Inspect this before calling update_ssl_settings.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/ssl`, {
          method: "GET",
          idempotent: true,
        });
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "update_ssl_settings",
    {
      title: "Update SSL/HTTPS settings",
      description:
        "Patch SSL, HTTPS redirect, TLS, or HSTS settings for a CDN domain. Enabling HSTS is hard to reverse in browsers until hsts_max_age expires; returns an error if no fields are provided. Read current state with get_ssl_settings first.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        ssl_status: z.boolean().optional().describe("True to enable edge SSL/TLS termination"),
        https_redirect: z.boolean().optional().describe("True to redirect HTTP requests to HTTPS"),
        replace_http: z.boolean().optional().describe("True to rewrite HTTP links to HTTPS in responses"),
        tls_version: z.string().optional().describe("Minimum allowed TLS version string"),
        hsts_status: z.boolean().optional().describe("True to enable HTTP Strict Transport Security (HSTS)"),
        hsts_max_age: z.string().optional().describe("HSTS max-age duration directive"),
        hsts_subdomain: z.boolean().optional().describe("True to include subdomains in HSTS policy"),
        hsts_preload: z.boolean().optional().describe("True to enable HSTS preload directive"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const { domain, ...patch } = args;
        const body: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(patch)) {
          if (v !== undefined) body[k] = v;
        }
        if (Object.keys(body).length === 0) {
          return toolError(new Error("Provide at least one SSL field to update"));
        }
        const data = await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/ssl`, {
          method: "PATCH",
          body,
        });
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
