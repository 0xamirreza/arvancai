import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";

/** AI-as-a-Service (/ai/v1) read tools. */
export function registerAiaasTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_ai_providers",
    {
      title: "List AI providers",
      description:
        "List AI model providers available in ArvanCloud AIaaS. Returns provider catalog entries without modifying account resources.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.aiaasRequest("providers", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_ai_models",
    {
      title: "List AI models",
      description:
        "List AI models available in ArvanCloud AIaaS. Returns model entries and exact IDs. Call this first to obtain model_id values before get_ai_model.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.aiaasRequest("models", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_ai_model",
    {
      title: "Get AI model",
      description:
        "Get detailed metadata for one AIaaS model by ID. Returns model specifications; returns not_found if missing. Obtain exact model_id values from list_ai_models.",
      inputSchema: z.object({
        model_id: z
          .string()
          .min(1)
          .describe("Exact AI model ID obtained from list_ai_models — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ model_id }) => {
      try {
        return toolResult(
          await ctx.client.aiaasRequest(`models/${encodeURIComponent(model_id)}`, {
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
    "list_ai_endpoints",
    {
      title: "List AI endpoints",
      description:
        "List deployed AI inference endpoints in ArvanCloud AIaaS. Returns endpoint entries and exact IDs. Call this first to obtain endpoint_id values before get_ai_endpoint.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.aiaasRequest("endpoints", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_ai_endpoint",
    {
      title: "Get AI endpoint",
      description:
        "Get configuration and runtime status for one AIaaS endpoint by ID. Returns endpoint details; returns not_found if missing. Obtain exact endpoint_id values from list_ai_endpoints.",
      inputSchema: z.object({
        endpoint_id: z
          .string()
          .min(1)
          .describe("Exact AI endpoint ID obtained from list_ai_endpoints — never invent or guess IDs"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ endpoint_id }) => {
      try {
        return toolResult(
          await ctx.client.aiaasRequest(`endpoints/${encodeURIComponent(endpoint_id)}`, {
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
    "list_ai_datasets",
    {
      title: "List AI datasets",
      description:
        "List datasets registered in ArvanCloud AIaaS (/ai/v1/datasets). Returns dataset metadata without modifying AIaaS resources.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.aiaasRequest("datasets", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_ai_knowledge_bases",
    {
      title: "List AI knowledge bases",
      description:
        "List knowledge bases configured in ArvanCloud AIaaS. Returns knowledge base entries without modifying resources.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return toolResult(
          await ctx.client.aiaasRequest("knowledge-bases", { method: "GET", idempotent: true }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_ai_buckets",
    {
      title: "List AI region buckets",
      description:
        "List AIaaS-accessible Object Storage buckets in a region (/ai/v1/buckets/{region}). Distinct from list_buckets (S3 HMAC) and list_storage_api_buckets (Storage management API).",
      inputSchema: z.object({
        region: z
          .string()
          .min(1)
          .describe("ArvanCloud data center region slug (e.g. ir-thr-c2)"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ region }) => {
      try {
        return toolResult(
          await ctx.client.aiaasRequest(`buckets/${encodeURIComponent(region)}`, {
            method: "GET",
            idempotent: true,
          }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
