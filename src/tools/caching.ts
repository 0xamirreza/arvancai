import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { CacheStatusSchema, DomainNameSchema, PurgeCacheSchema } from "../schemas/common.js";

export function registerCachingTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "get_caching_settings",
    {
      title: "Get CDN caching settings",
      description:
        "Get current CDN caching configuration for a domain. Returns caching mode, TTL settings, ignore-set-cookie, developer mode, and consistent uptime flags. Read this before calling update_caching_settings.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/caching`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "update_caching_settings",
    {
      title: "Update CDN caching settings",
      description:
        "Patch CDN caching settings for a domain. Changes how edge nodes cache responses and affects origin load; returns a validation error if no fields are provided. Inspect current values with get_caching_settings first.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        cache_status: CacheStatusSchema.optional(),
        cache_page_200: z
          .string()
          .optional()
          .describe("Edge cache duration for HTTP 200 responses"),
        cache_page_any: z
          .string()
          .optional()
          .describe("Edge cache duration for non-200 HTTP responses"),
        cache_browser: z
          .string()
          .optional()
          .describe("Browser cache TTL directive"),
        cache_ignore_sc: z
          .boolean()
          .optional()
          .describe("True to ignore origin Set-Cookie headers when deciding cacheability"),
        cache_developer_mode: z
          .boolean()
          .optional()
          .describe("True to temporarily bypass edge cache (developer mode)"),
        cache_consistent_uptime: z
          .boolean()
          .optional()
          .describe("True to keep serving stale cached content if the origin is unreachable"),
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
          return toolError(new Error("Provide at least one caching field to update"));
        }
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/caching`,
          { method: "PATCH", body },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "purge_cache",
    {
      title: "Purge CDN cache",
      description:
        "Invalidate cached edge content for a domain, either globally or for specific URLs. Using purge=all evicts the entire domain cache and can cause an origin traffic spike; prefer purge=individual with exact purge_urls whenever possible.",
      inputSchema: PurgeCacheSchema,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const body: Record<string, unknown> =
          args.purge === "all"
            ? { purge: "all" }
            : { purge: "individual", purge_urls: args.purge_urls };
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(args.domain)}/caching/purge`,
          { method: "POST", body },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
