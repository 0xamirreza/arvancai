import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";

const VodChannelIdSchema = z
  .string()
  .min(1)
  .describe("Exact VOD channel ID obtained from list_vod_channels — never invent or guess IDs");

/** VOD 2.0 tools. */
export function registerVodTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_vod_channels",
    {
      title: "List VOD channels",
      description:
        "List all Video-on-Demand (VOD 2.0) channels in the account. Returns channel summaries and exact IDs. Call this first to obtain channel_id values before get_vod_channel or list_vod_videos.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        const data = await ctx.client.vodRequest("channels", { method: "GET", idempotent: true });
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "list_vod_videos",
    {
      title: "List videos in a VOD channel",
      description:
        "List all videos belonging to one VOD channel. Returns video entries and exact video IDs for use with get_vod_video. Obtain exact channel_id values from list_vod_channels.",
      inputSchema: z.object({
        channel_id: VodChannelIdSchema,
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ channel_id }) => {
      try {
        const data = await ctx.client.vodRequest(
          `channels/${encodeURIComponent(channel_id)}/videos`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "get_vod_channel",
    {
      title: "Get VOD channel",
      description:
        "Get configuration and metadata for one VOD channel by ID. Returns channel details; returns not_found if missing. Obtain exact channel_id values from list_vod_channels.",
      inputSchema: z.object({ channel_id: VodChannelIdSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ channel_id }) => {
      try {
        return toolResult(
          await ctx.client.vodRequest(`channels/${encodeURIComponent(channel_id)}`, {
            method: "GET",
            idempotent: true,
          }),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "get_vod_video",
    {
      title: "Get VOD video",
      description:
        "Get details, processing status, and playback metadata for one VOD video by ID. Returns not_found if the ID does not exist. Obtain exact video_id values from list_vod_videos.",
      inputSchema: z.object({
        video_id: z
          .string()
          .min(1)
          .describe("Exact VOD video ID obtained from list_vod_videos — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ video_id }) => {
      try {
        return toolResult(
          await ctx.client.vodRequest(`videos/${encodeURIComponent(video_id)}`, {
            method: "GET",
            idempotent: true,
          }),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "list_vod_tags",
    {
      title: "List VOD tags",
      description:
        "List all tags defined in the VOD 2.0 account. Returns tag entries without modifying VOD resources.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(await ctx.client.vodRequest("tags", { method: "GET", idempotent: true }));
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "get_vod_domain",
    {
      title: "Get VOD domain settings",
      description:
        "Get VOD 2.0 delivery domain settings for the account. Distinct from get_live_domain and get_vads_domain, which return settings for LIVE and Video Ads.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.vodRequest("domain", { method: "GET", idempotent: true }),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "create_vod_channel",
    {
      title: "Create VOD channel",
      description:
        "Create a new VOD 2.0 channel with optional secure-link and ad settings. Adds a channel to the account immediately; inspect existing channels with list_vod_channels first to avoid duplicates.",
      inputSchema: z.object({
        title: z.string().min(1).describe("Display title for the new VOD channel"),
        description: z.string().optional().describe("Optional channel description"),
        secure_link_enabled: z.boolean().optional().describe("True to require signed secure links for playback"),
        secure_link_key: z.string().optional().describe("Signing secret key used when secure_link_enabled is true"),
        secure_link_with_ip: z.boolean().optional().describe("True to bind secure links to the client IP address"),
        ads_enabled: z.boolean().optional().describe("True to enable video ad insertion on the channel"),
        present_type: z.string().optional().describe("Optional VOD presentation type identifier"),
        campaign_id: z
          .string()
          .optional()
          .describe("Optional Video Ads campaign ID obtained from list_vads_channel_campaigns"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const body: Record<string, unknown> = { title: args.title };
        for (const key of [
          "description",
          "secure_link_enabled",
          "secure_link_key",
          "secure_link_with_ip",
          "ads_enabled",
          "present_type",
          "campaign_id",
        ] as const) {
          if (args[key] !== undefined) body[key] = args[key];
        }
        const data = await ctx.client.vodRequest("channels", { method: "POST", body });
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
