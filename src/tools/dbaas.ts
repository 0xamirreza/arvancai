import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { RegionSchema } from "../schemas/common.js";

/**
 * Managed Database — paths from IaaS OpenAPI 1.0 (iaas-1.0.json), not a separate portal card.
 * Base: https://napi.arvancloud.ir/ecc/v1
 */
export function registerDbaasTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_database_flavors",
    {
      title: "List DBaaS flavors",
      description:
        "List managed database (DBaaS) flavors available in a region (IaaS v1). Returns datastore types and flavor references. Call this before create_database to obtain valid datastoreType and flavorRef values.",
      inputSchema: z.object({ region: RegionSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ region }) => {
      try {
        return toolResult(
          await ctx.client.eccRequest(
            `regions/${encodeURIComponent(region)}/databases/flavors`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "create_database",
    {
      title: "Create DBaaS instance",
      description:
        "Provision a new managed database instance in a region (IaaS v1). Creates billable database infrastructure immediately. Obtain valid datastoreType and flavorRef values from list_database_flavors — never invent values.",
      inputSchema: z.object({
        region: RegionSchema,
        datastoreType: z
          .string()
          .min(1)
          .describe("Database engine/datastore type obtained from list_database_flavors"),
        flavorRef: z
          .string()
          .min(1)
          .describe("Database flavor reference ID obtained from list_database_flavors — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        return toolResult(
          await ctx.client.eccRequest(`regions/${encodeURIComponent(args.region)}/databases`, {
            method: "POST",
            body: {
              datastoreType: args.datastoreType,
              flavorRef: args.flavorRef,
            },
          }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
