import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { RegionSchema } from "../schemas/common.js";

export function registerCloudServerTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_servers",
    {
      title: "List Cloud Server instances",
      description:
        "List Cloud Server instances in a region using IaaS v1 (ecc/v1). Returns server entries with IDs, status, and network details. Use list_servers_v3 for the newer IaaS v3 API, and obtain server_id values here before get_server or power actions.",
      inputSchema: z.object({ region: RegionSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ region }) => {
      try {
        const data = await ctx.client.eccRequest(
          `regions/${encodeURIComponent(region)}/servers`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "list_images",
    {
      title: "List Cloud Server images",
      description:
        "List available operating system images in a Cloud Server region (IaaS v1). Returns image entries with exact IDs. Use an image ID from this list when calling create_server.",
      inputSchema: z.object({ region: RegionSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ region }) => {
      try {
        const data = await ctx.client.eccRequest(
          `regions/${encodeURIComponent(region)}/images`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "get_server",
    {
      title: "Get Cloud Server instance",
      description:
        "Get detailed configuration and runtime state for one Cloud Server instance (IaaS v1). Returns server metadata; returns not_found if the ID does not exist in the region. Obtain exact server_id values from list_servers.",
      inputSchema: z.object({
        region: RegionSchema,
        server_id: z
          .string()
          .min(1)
          .describe("Exact Cloud Server ID obtained from list_servers — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ region, server_id }) => {
      try {
        return toolResult(
          await ctx.client.eccRequest(
            `regions/${encodeURIComponent(region)}/servers/${encodeURIComponent(server_id)}`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "list_flavors",
    {
      title: "List Cloud Server flavors (IaaS v3)",
      description:
        "List available CPU/RAM/disk instance flavors in a region using IaaS v3 (ecc.{region}.arvanapis.ir/v3). Returns flavor definitions with exact IDs for provisioning servers. Use create_server or invoke_iaas_v3_api with a flavor ID from this response.",
      inputSchema: z.object({ region: RegionSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ region }) => {
      try {
        return toolResult(
          await ctx.client.eccV3Request(region, "flavors", { method: "GET", idempotent: true }),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "list_networks",
    {
      title: "List Cloud Server networks",
      description:
        "List Cloud Server networks available in a region (IaaS v1). Returns network entries with exact IDs and subnet metadata. Use a network ID from this response when calling create_server.",
      inputSchema: z.object({ region: RegionSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ region }) => {
      try {
        return toolResult(
          await ctx.client.eccRequest(`regions/${encodeURIComponent(region)}/networks`, {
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
    "create_server",
    {
      title: "Create Cloud Server instance",
      description:
        "Provision one or more new Cloud Server instances in a region (IaaS v1). Creates billable compute resources immediately; obtain exact network_id, flavor_id, and image_id from list_networks, list_flavors, and list_images before calling.",
      inputSchema: z.object({
        region: RegionSchema,
        name: z.string().min(1).describe("Hostname/display name for the new server instance"),
        network_id: z
          .string()
          .min(1)
          .describe("Exact network ID obtained from list_networks — never invent or guess IDs"),
        flavor_id: z
          .string()
          .min(1)
          .describe("Exact flavor ID obtained from list_flavors — never invent or guess IDs"),
        image_id: z
          .string()
          .min(1)
          .describe("Exact OS image ID obtained from list_images — never invent or guess IDs"),
        security_groups: z
          .array(
            z.object({
              name: z.string().min(1).describe("Security group name or ID to attach"),
            }),
          )
          .min(1)
          .describe("Non-empty list of security groups to attach: [{ \"name\": \"<sg-id-or-name>\" }]"),
        ssh_key: z
          .boolean()
          .optional()
          .describe("True to inject an SSH key pair during provisioning"),
        key_name: z
          .string()
          .optional()
          .describe("Existing SSH key-pair name in the region when ssh_key is true"),
        count: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Number of identical instances to create (positive integer)"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const body: Record<string, unknown> = {
          name: args.name,
          network_id: args.network_id,
          flavor_id: args.flavor_id,
          image_id: args.image_id,
          security_groups: args.security_groups,
        };
        if (args.ssh_key !== undefined) body.ssh_key = args.ssh_key;
        if (args.key_name !== undefined) body.key_name = args.key_name;
        if (args.count !== undefined) body.count = args.count;
        const data = await ctx.client.eccRequest(
          `regions/${encodeURIComponent(args.region)}/servers`,
          { method: "POST", body },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "power_on_server",
    {
      title: "Power on Cloud Server",
      description:
        "Power on a stopped Cloud Server instance (IaaS v1). Starts booting the target instance asynchronously. Obtain exact server_id values from list_servers and verify status with get_server afterwards.",
      inputSchema: z.object({
        region: RegionSchema,
        server_id: z
          .string()
          .min(1)
          .describe("Exact Cloud Server ID obtained from list_servers — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ region, server_id }) => {
      try {
        return toolResult(
          await ctx.client.eccRequest(
            `regions/${encodeURIComponent(region)}/servers/${encodeURIComponent(server_id)}/power-on`,
            { method: "POST" },
          ),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "power_off_server",
    {
      title: "Power off Cloud Server",
      description:
        "Power off a running Cloud Server instance (IaaS v1). Stops workloads running on the server and causes immediate downtime until power_on_server is called. Verify exact server_id via list_servers before calling.",
      inputSchema: z.object({
        region: RegionSchema,
        server_id: z
          .string()
          .min(1)
          .describe("Exact Cloud Server ID obtained from list_servers — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ region, server_id }) => {
      try {
        return toolResult(
          await ctx.client.eccRequest(
            `regions/${encodeURIComponent(region)}/servers/${encodeURIComponent(server_id)}/power-off`,
            { method: "POST" },
          ),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "reboot_server",
    {
      title: "Reboot Cloud Server",
      description:
        "Reboot a Cloud Server instance (IaaS v1). Briefly interrupts running services while the instance restarts. Verify exact server_id via list_servers before calling and check status with get_server afterwards.",
      inputSchema: z.object({
        region: RegionSchema,
        server_id: z
          .string()
          .min(1)
          .describe("Exact Cloud Server ID obtained from list_servers — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ region, server_id }) => {
      try {
        return toolResult(
          await ctx.client.eccRequest(
            `regions/${encodeURIComponent(region)}/servers/${encodeURIComponent(server_id)}/reboot`,
            { method: "POST" },
          ),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "list_servers_v3",
    {
      title: "List Cloud Servers (IaaS API v3)",
      description:
        "List Cloud Server instances in a region using IaaS v3 (ecc.{region}.arvanapis.ir/v3) with optional pagination. Returns paginated server entries; prefer this over list_servers when working with IaaS v3 workflows.",
      inputSchema: z.object({
        region: RegionSchema,
        page: z.number().int().positive().optional().describe("1-based page number to retrieve"),
        perPage: z.number().int().positive().optional().describe("Number of server entries to return per page"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ region, page, perPage }) => {
      try {
        return toolResult(
          await ctx.client.eccV3Request(region, "servers", {
            method: "GET",
            idempotent: true,
            query: { page, perPage },
          }),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "get_region_quota",
    {
      title: "Get Cloud Server region quota",
      description:
        "Get IaaS v1 compute resource quota limits and usage for a region (not account wallet balance). Returns regional capacity limits such as CPU/RAM/instance quotas; billing wallet balance has no public REST API.",
      inputSchema: z.object({ region: RegionSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ region }) => {
      try {
        return toolResult(
          await ctx.client.eccRequest(`regions/${encodeURIComponent(region)}/quota`, {
            method: "GET",
            idempotent: true,
          }),
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
