import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { ZoneSchema } from "../schemas/common.js";

const NamespaceSchema = z
  .string()
  .min(1)
  .describe("Kubernetes/CaaS namespace name");

/** Cloud Container (CaaS) curated read tools (Kubernetes-style API). */
export function registerCaasTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_caas_pods",
    {
      title: "List CaaS pods",
      description:
        "List pods in a Cloud Container (CaaS) namespace for a zone. Returns pod names, phases, and status metadata. Call this first to obtain exact pod names before get_caas_pod or get_caas_pod_logs.",
      inputSchema: z.object({ zone: ZoneSchema, namespace: NamespaceSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ zone, namespace }) => {
      try {
        return toolResult(
          await ctx.client.caasRequest(
            zone,
            `api/v1/namespaces/${encodeURIComponent(namespace)}/pods`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_caas_pod",
    {
      title: "Get CaaS pod",
      description:
        "Get detailed spec and status for one CaaS pod. Returns container states and pod conditions; returns not_found if the pod does not exist. Obtain exact pod names from list_caas_pods.",
      inputSchema: z.object({
        zone: ZoneSchema,
        namespace: NamespaceSchema,
        name: z.string().min(1).describe("Exact pod name obtained from list_caas_pods"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ zone, namespace, name }) => {
      try {
        return toolResult(
          await ctx.client.caasRequest(
            zone,
            `api/v1/namespaces/${encodeURIComponent(namespace)}/pods/${encodeURIComponent(name)}`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_caas_pod_logs",
    {
      title: "Get CaaS pod logs",
      description:
        "Fetch container log output for one CaaS pod. Returns `{ zone, namespace, pod, logs }` when the API responds with plain text, or the raw JSON payload otherwise. Obtain exact pod names from list_caas_pods.",
      inputSchema: z.object({
        zone: ZoneSchema,
        namespace: NamespaceSchema,
        name: z.string().min(1).describe("Exact pod name obtained from list_caas_pods"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ zone, namespace, name }) => {
      try {
        const data = await ctx.client.caasRequest<string | unknown>(
          zone,
          `api/v1/namespaces/${encodeURIComponent(namespace)}/pods/${encodeURIComponent(name)}/log`,
          { method: "GET", idempotent: true, accept: "text" },
        );
        return toolResult(typeof data === "string" ? { zone, namespace, pod: name, logs: data } : data);
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_caas_deployments",
    {
      title: "List CaaS deployments",
      description:
        "List deployments in a CaaS namespace for a zone. Returns deployment names, replica counts, and rollout status. Use returned deployment names with get_caas_deployment.",
      inputSchema: z.object({ zone: ZoneSchema, namespace: NamespaceSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ zone, namespace }) => {
      try {
        return toolResult(
          await ctx.client.caasRequest(
            zone,
            `apis/apps/v1/namespaces/${encodeURIComponent(namespace)}/deployments`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_caas_deployment",
    {
      title: "Get CaaS deployment",
      description:
        "Get detailed spec and rollout status for one CaaS deployment. Returns replica state and pod template metadata; returns not_found if missing. Obtain exact deployment names from list_caas_deployments.",
      inputSchema: z.object({
        zone: ZoneSchema,
        namespace: NamespaceSchema,
        name: z.string().min(1).describe("Exact deployment name obtained from list_caas_deployments"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ zone, namespace, name }) => {
      try {
        return toolResult(
          await ctx.client.caasRequest(
            zone,
            `apis/apps/v1/namespaces/${encodeURIComponent(namespace)}/deployments/${encodeURIComponent(name)}`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_caas_services",
    {
      title: "List CaaS services",
      description:
        "List Kubernetes Services in a CaaS namespace for a zone. Returns service definitions, selectors, and exposed ports without modifying cluster state.",
      inputSchema: z.object({ zone: ZoneSchema, namespace: NamespaceSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ zone, namespace }) => {
      try {
        return toolResult(
          await ctx.client.caasRequest(
            zone,
            `api/v1/namespaces/${encodeURIComponent(namespace)}/services`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_caas_configmaps",
    {
      title: "List CaaS configmaps",
      description:
        "List ConfigMaps in a CaaS namespace for a zone. Returns ConfigMap names and non-secret configuration entries without modifying cluster state.",
      inputSchema: z.object({ zone: ZoneSchema, namespace: NamespaceSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ zone, namespace }) => {
      try {
        return toolResult(
          await ctx.client.caasRequest(
            zone,
            `api/v1/namespaces/${encodeURIComponent(namespace)}/configmaps`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
