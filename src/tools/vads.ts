import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";

const VadsChannelIdSchema = z
  .string()
  .min(1)
  .describe("Exact Video Ads channel ID obtained from list_vads_channels — never invent or guess IDs");

/** Video Ads (VADS 2.0) tools. */
export function registerVadsTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_vads_channels",
    {
      title: "List Video Ads channels",
      description:
        "List all Video Ads (VADS 2.0) channels in the account. Returns channel summaries and exact IDs. Call this first to obtain channel_id values before get_vads_channel or list_vads_channel_campaigns.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.vadsRequest("channels", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_vads_channel",
    {
      title: "Get Video Ads channel",
      description:
        "Get configuration and metadata for one Video Ads (VADS 2.0) channel by ID. Returns not_found if missing. Obtain exact channel_id values from list_vads_channels.",
      inputSchema: z.object({ channel_id: VadsChannelIdSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ channel_id }) => {
      try {
        return toolResult(
          await ctx.client.vadsRequest(`channels/${encodeURIComponent(channel_id)}`, {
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
    "list_vads_channel_campaigns",
    {
      title: "List campaigns for a Video Ads channel",
      description:
        "List ad campaigns belonging to one Video Ads (VADS 2.0) channel. Returns campaign entries and exact IDs for use with get_vads_campaign. Obtain exact channel_id values from list_vads_channels.",
      inputSchema: z.object({ channel_id: VadsChannelIdSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ channel_id }) => {
      try {
        return toolResult(
          await ctx.client.vadsRequest(
            `channels/${encodeURIComponent(channel_id)}/campaigns`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_vads_campaign",
    {
      title: "Get Video Ads campaign",
      description:
        "Get details and status for one Video Ads (VADS 2.0) campaign by ID. Returns not_found if missing. Obtain exact campaign_id values from list_vads_channel_campaigns.",
      inputSchema: z.object({
        campaign_id: z
          .string()
          .min(1)
          .describe("Exact Video Ads campaign ID obtained from list_vads_channel_campaigns — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ campaign_id }) => {
      try {
        return toolResult(
          await ctx.client.vadsRequest(`campaigns/${encodeURIComponent(campaign_id)}`, {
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
    "get_vads_domain",
    {
      title: "Get Video Ads domain",
      description:
        "Get Video Ads (VADS 2.0) domain settings for the account. Distinct from get_vod_domain and get_live_domain, which return settings for VOD and LIVE.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.vadsRequest("domain", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
