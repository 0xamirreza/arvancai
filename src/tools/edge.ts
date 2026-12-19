import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";

const EdgeComputeIdSchema = z
  .string()
  .min(1)
  .describe("Exact Edge Compute app ID obtained from list_edge_computes — never invent or guess IDs");

/** Edge Computing tools. */
export function registerEdgeTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_edge_computes",
    {
      title: "List Edge Computes",
      description:
        "List Edge Computing applications in the account with optional filtering and pagination. Returns app summaries and exact IDs. Call this first to obtain edge_compute_id values before inspecting routes, deployments, or env variables.",
      inputSchema: z.object({
        application: z.string().optional().describe("Optional application name filter"),
        q: z.string().optional().describe("Optional search query string"),
        page: z.number().int().positive().optional().describe("1-based page number to retrieve"),
        per_page: z.number().int().positive().optional().describe("Number of Edge Compute items per page"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        return toolResult(
          await ctx.client.edgeRequest("edge-computes", {
            method: "GET",
            idempotent: true,
            query: {
              application: args.application,
              q: args.q,
              page: args.page,
              per_page: args.per_page,
            },
          }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_edge_compute",
    {
      title: "Get Edge Compute",
      description:
        "Get configuration and status of one Edge Compute application by ID. Returns app metadata; returns not_found if the ID does not exist. Obtain exact edge_compute_id values from list_edge_computes.",
      inputSchema: z.object({ edge_compute_id: EdgeComputeIdSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ edge_compute_id }) => {
      try {
        return toolResult(
          await ctx.client.edgeRequest(`edge-computes/${encodeURIComponent(edge_compute_id)}`, {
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
    "list_edge_routes",
    {
      title: "List Edge Compute routes",
      description:
        "List URL routing rules attached to an Edge Compute application. Returns route IDs, domains, URL patterns, and active/inactive statuses. Call this first to obtain route_id values before update_edge_route or delete_edge_route.",
      inputSchema: z.object({ edge_compute_id: EdgeComputeIdSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ edge_compute_id }) => {
      try {
        return toolResult(
          await ctx.client.edgeRequest(
            `edge-computes/${encodeURIComponent(edge_compute_id)}/routes`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "create_edge_route",
    {
      title: "Create Edge Computing route",
      description:
        "Create a URL route binding an Edge Compute app to a CDN domain path pattern. Immediately directs matching requests to the Edge Compute app when status is active. Check existing routes with list_edge_routes first to avoid conflicts.",
      inputSchema: z.object({
        edge_compute_id: EdgeComputeIdSchema,
        domain: z
          .string()
          .min(1)
          .describe("Apex or registered CDN domain name without protocol or path (e.g. example.com)"),
        url: z.string().min(1).describe("URL path pattern / URI template to match (e.g. /app/*)"),
        status: z
          .enum(["active", "inactive"])
          .describe("Route state: active (handles matching traffic) or inactive (disabled)"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        return toolResult(
          await ctx.client.edgeRequest(
            `edge-computes/${encodeURIComponent(args.edge_compute_id)}/routes`,
            {
              method: "POST",
              body: { domain: args.domain, url: args.url, status: args.status },
            },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "update_edge_route",
    {
      title: "Update Edge Computing route",
      description:
        "Update an existing Edge Compute route's URL pattern, domain, or active/inactive status. Alters which edge requests invoke the app; returns an error if no fields are provided. Obtain route_id values from list_edge_routes first.",
      inputSchema: z.object({
        edge_compute_id: EdgeComputeIdSchema,
        route_id: z
          .string()
          .min(1)
          .describe("Exact route ID obtained from list_edge_routes — never invent or guess IDs"),
        url: z.string().optional().describe("Updated URL path pattern (e.g. /app/*)"),
        status: z
          .enum(["active", "inactive"])
          .optional()
          .describe("Updated route state: active or inactive"),
        domain: z
          .string()
          .optional()
          .describe("Updated CDN domain name without protocol or path (e.g. example.com)"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const body: Record<string, unknown> = {};
        if (args.url !== undefined) body.url = args.url;
        if (args.status !== undefined) body.status = args.status;
        if (args.domain !== undefined) body.domain = args.domain;
        if (!Object.keys(body).length) {
          return toolError(new Error("Provide url/status/domain to update"));
        }
        return toolResult(
          await ctx.client.edgeRequest(
            `edge-computes/${encodeURIComponent(args.edge_compute_id)}/routes/${encodeURIComponent(args.route_id)}`,
            { method: "PUT", body },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "delete_edge_route",
    {
      title: "Delete Edge Computing route",
      description:
        "Permanently delete a single Edge Compute route by ID. Irreversibly stops matching requests from routing to the Edge Compute app; operates on one exact route only. Verify edge_compute_id and route_id via list_edge_routes first.",
      inputSchema: z.object({
        edge_compute_id: EdgeComputeIdSchema,
        route_id: z
          .string()
          .min(1)
          .describe("Exact route ID obtained from list_edge_routes — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ edge_compute_id, route_id }) => {
      try {
        return toolResult(
          await ctx.client.edgeRequest(
            `edge-computes/${encodeURIComponent(edge_compute_id)}/routes/${encodeURIComponent(route_id)}`,
            { method: "DELETE" },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_edge_plans",
    {
      title: "List Edge Computing plans",
      description:
        "List available Edge Computing service plans. Returns plan options and limits without modifying account settings.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(await ctx.client.edgeRequest("plans", { method: "GET", idempotent: true }));
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_edge_templates",
    {
      title: "List Edge Computing templates",
      description:
        "List starter templates available for Edge Computing applications. Returns template definitions without creating or modifying apps.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.edgeRequest("templates", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_edge_namespace",
    {
      title: "Get Edge namespace settings",
      description:
        "Get account-level Edge Computing namespace settings. Returns namespace metadata used when deploying Edge Compute apps with deploy_edge_compute.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.edgeRequest("namespace", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_edge_deployments",
    {
      title: "List Edge Compute deployments",
      description:
        "List deployment history for one Edge Compute application. Returns deployment records and statuses. Obtain exact edge_compute_id values from list_edge_computes.",
      inputSchema: z.object({ edge_compute_id: EdgeComputeIdSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ edge_compute_id }) => {
      try {
        return toolResult(
          await ctx.client.edgeRequest(
            `edge-computes/${encodeURIComponent(edge_compute_id)}/deployments`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_edge_env_variables",
    {
      title: "List Edge Compute env variables",
      description:
        "List environment variables configured on one Edge Compute application. Returns variable keys and metadata; obtain exact edge_compute_id values from list_edge_computes before calling or updating via set_edge_env_variable.",
      inputSchema: z.object({ edge_compute_id: EdgeComputeIdSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ edge_compute_id }) => {
      try {
        return toolResult(
          await ctx.client.edgeRequest(
            `edge-computes/${encodeURIComponent(edge_compute_id)}/env-variables`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "set_edge_env_variable",
    {
      title: "Set Edge Compute env variable",
      description:
        "Add or set an environment variable on an Edge Compute application. Modifies runtime configuration for that app; inspect existing keys with list_edge_env_variables and verify edge_compute_id via list_edge_computes first.",
      inputSchema: z.object({
        edge_compute_id: EdgeComputeIdSchema,
        key: z.string().min(1).describe("Environment variable name"),
        value: z.string().describe("Environment variable value (serialized JSON string if type=json)"),
        type: z.enum(["string", "json"]).describe("Value type: string or json"),
        is_secret: z.boolean().describe("True to mark the variable as a secret value"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        return toolResult(
          await ctx.client.edgeRequest(
            `edge-computes/${encodeURIComponent(args.edge_compute_id)}/env-variables`,
            {
              method: "POST",
              body: {
                key: args.key,
                value: args.value,
                type: args.type,
                is_secret: args.is_secret,
              },
            },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "deploy_edge_compute",
    {
      title: "Deploy Edge Compute",
      description:
        "Deploy bundled code to create or update an Edge Compute application. Publishes a new deployment immediately; check existing apps with list_edge_computes and namespace settings with get_edge_namespace first.",
      inputSchema: z.object({
        name: z.string().min(1).describe("Target Edge Compute application name"),
        bundled_code: z.string().min(1).describe("Bundled JavaScript source code to deploy"),
        namespace: z.string().optional().describe("Optional Edge namespace (from get_edge_namespace)"),
        tag: z.string().optional().describe("Optional deployment tag label"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const body: Record<string, unknown> = {
          name: args.name,
          bundled_code: args.bundled_code,
        };
        if (args.namespace !== undefined) body.namespace = args.namespace;
        if (args.tag !== undefined) body.tag = args.tag;
        return toolResult(
          await ctx.client.edgeRequest("edge-computes/deploy", { method: "POST", body }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
