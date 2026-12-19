import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";

/** Live Streaming (LIVE 2.0) tools. */
export function registerLiveTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_live_streams",
    {
      title: "List LIVE streams",
      description:
        "List all LIVE 2.0 streaming channels/streams in the account. Returns stream entries and exact IDs. Call this first to obtain stream_id values before get_live_stream.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.liveRequest("streams", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_live_stream",
    {
      title: "Get LIVE stream",
      description:
        "Get configuration and live status for one LIVE 2.0 stream by ID. Returns stream details; returns not_found if the ID does not exist. Obtain exact stream_id values from list_live_streams.",
      inputSchema: z.object({
        stream_id: z
          .string()
          .min(1)
          .describe("Exact LIVE stream ID obtained from list_live_streams — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ stream_id }) => {
      try {
        return toolResult(
          await ctx.client.liveRequest(`streams/${encodeURIComponent(stream_id)}`, {
            method: "GET",
            idempotent: true,
          }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_live_domain",
    {
      title: "Get LIVE domain settings",
      description:
        "Get LIVE 2.0 delivery domain settings for the account. Distinct from get_vod_domain and get_vads_domain, which return settings for VOD and Video Ads.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.liveRequest("domain", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_live_watermarks",
    {
      title: "List LIVE watermarks",
      description:
        "List all watermarks configured in the LIVE 2.0 account. Returns watermark metadata without modifying streams.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.liveRequest("watermarks", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
