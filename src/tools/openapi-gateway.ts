import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ArvanCloudClient } from "../client/arvancloud-client.js";
import { ArvanCloudError } from "../client/errors.js";
import { findAllowedOp, loadAllowlist, normalizePath, type Allowlist } from "../openapi/allowlist.js";
import { RegionSchema, ZoneSchema } from "../schemas/common.js";
import { toolError, toolResult } from "./helpers.js";

const MethodSchema = z
  .enum(["GET", "POST", "PUT", "PATCH", "DELETE"])
  .describe("HTTP method for the OpenAPI operation: GET, POST, PUT, PATCH, or DELETE");

type InvokeArgs = {
  method: z.infer<typeof MethodSchema>;
  path: string;
  query?: Record<string, string | number | boolean>;
  body?: unknown;
  zone?: string;
  region?: string;
};

function assertAllowed(allowlist: Allowlist, method: string, path: string) {
  const hit = findAllowedOp(allowlist, method, path);
  if (!hit) {
    throw new ArvanCloudError(
      "validation",
      `Path/method not in official OpenAPI allowlist for ${allowlist.product}: ${method} ${path}. Source: ${allowlist.source}`,
      { details: { product: allowlist.product, method, path } },
    );
  }
  return hit;
}

/** Strip a prefix from path when base URL already includes it. */
function stripPrefix(path: string, prefix: string): string {
  const n = normalizePath(path);
  const p = normalizePath(prefix);
  if (n === p) return "/";
  if (n.startsWith(`${p}/`)) return n.slice(p.length) || "/";
  return n;
}

function registerInvoker(
  server: McpServer,
  client: ArvanCloudClient,
  opts: {
    name: string;
    title: string;
    product: string;
    description: string;
    needsZone?: boolean;
    needsRegion?: boolean;
    execute: (args: InvokeArgs) => Promise<unknown>;
  },
) {
  const allowlist = loadAllowlist(opts.product);
  const shape: Record<string, z.ZodTypeAny> = {
    method: MethodSchema,
    path: z
      .string()
      .min(1)
      .describe(
        `Concrete path matching the ${allowlist.product} OpenAPI allowlist (fill path params; dot-segments and encoded traversal are rejected)`,
      ),
    query: z
      .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
      .optional()
      .describe("Optional query string key/value parameters (string, number, or boolean values)"),
    body: z
      .unknown()
      .optional()
      .describe("Optional JSON request body for POST, PUT, or PATCH operations (ignored on GET/DELETE)"),
  };
  if (opts.needsZone) {
    shape.zone = ZoneSchema;
  }
  if (opts.needsRegion) {
    shape.region = RegionSchema;
  }

  server.registerTool(
    opts.name,
    {
      title: opts.title,
      description: `${opts.description} Validates method and path against ${allowlist.operations.length} allowlisted ${opts.product} OpenAPI (${allowlist.version ?? "latest"}) operations and rejects unknown or traversal paths. Blocked for non-GET methods when ARVANCLOUD_READ_ONLY=1; confirm destructive DELETE/write calls before invoking.`,
      inputSchema: z.object(shape),
      annotations: {
        readOnlyHint: false,
        openWorldHint: true,
        destructiveHint: true,
      },
    },
    async (args) => {
      try {
        const method = args.method as InvokeArgs["method"];
        const path = normalizePath(String(args.path));
        assertAllowed(allowlist, method, path);
        const data = await opts.execute({
          method,
          path,
          query: args.query as InvokeArgs["query"],
          body: args.body,
          zone: args.zone as string | undefined,
          region: args.region as string | undefined,
        });
        return toolResult({
          openapi: { product: allowlist.product, source: allowlist.source },
          request: { method, path, query: args.query ?? null },
          data,
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );
}

/**
 * Full OpenAPI surface via validated invokers (not free-form raw API).
 * Prefer curated named tools for common flows; use these for remaining ops.
 */
export function registerOpenApiGatewayTools(server: McpServer, client: ArvanCloudClient): void {
  registerInvoker(server, client, {
    name: "invoke_cdn_api",
    title: "Invoke CDN OpenAPI operation",
    product: "cdn",
    description:
      "Execute an allowlisted CDN v4.0 OpenAPI request on napi.arvancloud.ir/cdn/4.0. Prefer dedicated named CDN/DNS/security/report tools when available.",
    execute: ({ method, path, query, body }) =>
      client.cdnRequest(path.replace(/^\//, ""), {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      }),
  });

  registerInvoker(server, client, {
    name: "invoke_storage_api",
    title: "Invoke Object Storage management OpenAPI",
    product: "storage",
    description:
      "Execute an allowlisted Storage management API request on storage.arvanapis.ir/v1 (strips leading /v1 if present; uses Machine User API key, not S3 HMAC). Prefer dedicated storage tools when available.",
    execute: ({ method, path, query, body }) => {
      const relative = stripPrefix(path, "/v1").replace(/^\//, "");
      return client.storageApiRequest(relative, {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      });
    },
  });

  registerInvoker(server, client, {
    name: "invoke_iaas_v1_api",
    title: "Invoke IaaS OpenAPI v1 (ecc/v1)",
    product: "iaas_v1",
    description:
      "Execute an allowlisted IaaS v1 request on napi.arvancloud.ir/ecc/v1 (e.g. /regions/ir-thr-c2/servers). Prefer dedicated named Cloud Server/DBaaS tools when available, and use invoke_iaas_v3_api for v3 endpoints.",
    execute: ({ method, path, query, body }) =>
      client.eccRequest(path.replace(/^\//, ""), {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      }),
  });

  registerInvoker(server, client, {
    name: "invoke_iaas_v3_api",
    title: "Invoke IaaS OpenAPI v3",
    product: "iaas_v3",
    needsRegion: true,
    description:
      "Execute an allowlisted IaaS v3 request on ecc.{region}.arvanapis.ir/v3 (servers, volumes, firewalls, networks). Prefer list_servers_v3/list_flavors when sufficient, and use invoke_iaas_v1_api for legacy ecc/v1 endpoints.",
    execute: ({ method, path, query, body, region }) => {
      if (!region) throw new ArvanCloudError("validation", "region is required for IaaS v3");
      return client.eccV3Request(region, path.replace(/^\//, ""), {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      });
    },
  });

  registerInvoker(server, client, {
    name: "invoke_vod_api",
    title: "Invoke VOD OpenAPI",
    product: "vod",
    description:
      "Execute an allowlisted VOD 2.0 OpenAPI request on napi.arvancloud.ir/vod/2.0 (channels, videos, files, reports). Prefer dedicated named VOD tools when available.",
    execute: ({ method, path, query, body }) =>
      client.vodRequest(path.replace(/^\//, ""), {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      }),
  });

  registerInvoker(server, client, {
    name: "invoke_live_api",
    title: "Invoke LIVE OpenAPI",
    product: "live",
    description:
      "Execute an allowlisted LIVE 2.0 OpenAPI request on napi.arvancloud.ir/live/2.0 (streams, watermarks, reports, metrics). Prefer dedicated named LIVE tools when available.",
    execute: ({ method, path, query, body }) =>
      client.liveRequest(path.replace(/^\//, ""), {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      }),
  });

  registerInvoker(server, client, {
    name: "invoke_vads_api",
    title: "Invoke Video Ads OpenAPI",
    product: "vads",
    description:
      "Execute an allowlisted Video Ads (VADS 2.0) OpenAPI request on napi.arvancloud.ir/vads/2.0 (channels, campaigns, ads, transactions). Prefer dedicated named VADS tools when available.",
    execute: ({ method, path, query, body }) =>
      client.vadsRequest(path.replace(/^\//, ""), {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      }),
  });

  registerInvoker(server, client, {
    name: "invoke_edge_api",
    title: "Invoke Edge Computing OpenAPI",
    product: "edge",
    description:
      "Execute an allowlisted Edge Computing request on napi.arvancloud.ir/edge-computing/v1. Prefer dedicated named Edge tools when available.",
    execute: ({ method, path, query, body }) =>
      client.edgeRequest(path.replace(/^\//, ""), {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      }),
  });

  registerInvoker(server, client, {
    name: "invoke_caas_api",
    title: "Invoke CaaS / Cloud Container OpenAPI",
    product: "caas",
    needsZone: true,
    description:
      "Execute an allowlisted Cloud Container (CaaS) Kubernetes-style request on caas/v2/zones/{zone} (e.g. /api/v1/namespaces/my-ns/pods). Prefer dedicated named CaaS read tools when available.",
    execute: ({ method, path, query, body, zone }) => {
      if (!zone) throw new ArvanCloudError("validation", "zone is required for CaaS");
      return client.caasRequest(zone, path.replace(/^\//, ""), {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      });
    },
  });

  registerInvoker(server, client, {
    name: "invoke_aiaas_api",
    title: "Invoke AI-as-a-Service OpenAPI",
    product: "aiaas",
    description:
      "Execute an allowlisted AI-as-a-Service request on napi.arvancloud.ir/ai/v1 (strips leading /ai/v1 if present). Prefer dedicated named AIaaS tools when available.",
    execute: ({ method, path, query, body }) => {
      const relative = stripPrefix(path, "/ai/v1").replace(/^\//, "");
      return client.aiaasRequest(relative, {
        method,
        query,
        body: method === "GET" || method === "DELETE" ? undefined : body,
        idempotent: method === "GET",
      });
    },
  });
}
