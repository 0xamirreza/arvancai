import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { DomainNameSchema } from "../schemas/common.js";

/** Periods supported by CDN OpenAPI reports. */
const PeriodSchema = z
  .enum(["1h", "3h", "6h", "12h", "24h", "7d", "30d"])
  .default("3h")
  .describe("Report lookback window: 1h, 3h, 6h, 12h, 24h, 7d, or 30d (defaults to 3h)");

/** CDN domain analytics report tools. */
export function registerCdnReportTools(server: McpServer, ctx: ToolContext): void {
  const report = (
    name: string,
    title: string,
    suffix: string,
    description: string,
  ) => {
    server.registerTool(
      name,
      {
        title,
        description,
        inputSchema: z.object({
          domain: DomainNameSchema,
          period: PeriodSchema,
        }),
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
      },
      async ({ domain, period }) => {
        try {
          return toolResult(
            await ctx.client.cdnRequest(
              `domains/${encodeURIComponent(domain)}/reports/${suffix}`,
              { method: "GET", idempotent: true, query: { period } },
            ),
          );
        } catch (e) {
          return toolError(e);
        }
      },
    );
  };

  report(
    "get_cdn_traffic_report",
    "CDN traffic/requests report",
    "traffics",
    "Get CDN request and bandwidth traffic metrics for a domain over a time window. Returns time-series traffic data for the selected period. Use get_cdn_visitors_report for unique visitors or get_cdn_status_report for HTTP status breakdowns.",
  );
  report(
    "get_cdn_visitors_report",
    "CDN unique visitors report",
    "visitors",
    "Get unique visitor metrics for a CDN domain over a time window. Returns aggregated visitor counts for the selected period. Use get_cdn_traffic_report for total request and bandwidth volume.",
  );
  report(
    "get_cdn_geo_report",
    "CDN geo traffic map report",
    "traffics/map",
    "Get geographic traffic distribution data for a CDN domain over a time window. Returns per-region traffic metrics suitable for geo breakdown analysis. Pair with get_cdn_traffic_report for total volume trends.",
  );
  report(
    "get_cdn_response_time_report",
    "CDN response-time report",
    "response-time",
    "Get response-time latency metrics for a CDN domain over a time window. Returns latency report series to diagnose slow edge or origin responses. Combine with get_cdn_status_report during incident triage.",
  );
  report(
    "get_cdn_status_report",
    "CDN HTTP status-code report",
    "status",
    "Get HTTP status-code distribution metrics for a CDN domain over a time window. Returns status-code report series to spot 4xx/5xx spikes. Combine with get_cdn_response_time_report for incident analysis.",
  );
  report(
    "get_cdn_high_request_ips",
    "CDN high-request IPs report",
    "high-request-ips",
    "Get the highest-request client IPs hitting a CDN domain over a time window. Returns top client IP entries for traffic-spike or abuse triage. Requires a Professional+ domain plan; lower plans may return an authorization or plan error.",
  );
}
