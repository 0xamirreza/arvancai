import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import {
  CreateDnsRecordSchema,
  DomainNameSchema,
  RecordIdSchema,
  UpdateDnsRecordSchema,
} from "../schemas/common.js";

export function registerDnsTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_dns_records",
    {
      title: "List DNS records",
      description:
        "List all DNS records configured for a CDN domain. Returns each record's exact ID, type, name, value, TTL, and cloud proxy flag. Call this first to obtain exact record_id values before get_dns_record, update_dns_record, delete_dns_record, or set_dns_record_cloud.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/dns-records`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "get_dns_record",
    {
      title: "Get DNS record",
      description:
        "Get full configuration details for one DNS record by ID. Returns the record's type, name, value, TTL, and proxy settings; returns not_found if the ID does not exist. Obtain exact record_id values from list_dns_records.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        record_id: RecordIdSchema,
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, record_id }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/dns-records/${encodeURIComponent(record_id)}`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "create_dns_record",
    {
      title: "Create DNS record",
      description:
        "Create a new DNS record in a domain's zone. Modifies live DNS resolution once propagated; value structure must match the selected record type. Check existing records with list_dns_records first to avoid unintended duplicates.",
      inputSchema: CreateDnsRecordSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const { domain, ...rest } = args;
        const body: Record<string, unknown> = {
          type: rest.type,
          name: rest.name,
          value: rest.value,
        };
        if (rest.ttl !== undefined) body.ttl = rest.ttl;
        if (rest.cloud !== undefined) body.cloud = rest.cloud;
        if (rest.upstream_https !== undefined) body.upstream_https = rest.upstream_https;
        if (rest.ip_filter_mode !== undefined) body.ip_filter_mode = rest.ip_filter_mode;
        if (rest.matching_type !== undefined) body.matching_type = rest.matching_type;
        if (rest.selector !== undefined) body.selector = rest.selector;
        if (rest.usage !== undefined) body.usage = rest.usage;

        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/dns-records`,
          { method: "POST", body },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "update_dns_record",
    {
      title: "Update DNS record",
      description:
        "Replace configuration fields of an existing DNS record by ID. Changes live DNS routing and proxy behavior for that record. Obtain record_id from list_dns_records and inspect the current state with get_dns_record before updating.",
      inputSchema: UpdateDnsRecordSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const { domain, record_id, ...rest } = args;
        const body: Record<string, unknown> = {
          type: rest.type,
          name: rest.name,
          value: rest.value,
        };
        if (rest.ttl !== undefined) body.ttl = rest.ttl;
        if (rest.cloud !== undefined) body.cloud = rest.cloud;
        if (rest.upstream_https !== undefined) body.upstream_https = rest.upstream_https;
        if (rest.ip_filter_mode !== undefined) body.ip_filter_mode = rest.ip_filter_mode;
        if (rest.matching_type !== undefined) body.matching_type = rest.matching_type;
        if (rest.selector !== undefined) body.selector = rest.selector;
        if (rest.usage !== undefined) body.usage = rest.usage;

        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/dns-records/${encodeURIComponent(record_id)}`,
          { method: "PUT", body },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "delete_dns_record",
    {
      title: "Delete DNS record",
      description:
        "Permanently delete a single DNS record by ID. Irreversibly removes DNS resolution for that host entry; operates on one exact record only and cannot bulk-delete. Obtain and verify record_id via list_dns_records before calling.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        record_id: RecordIdSchema,
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ domain, record_id }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/dns-records/${encodeURIComponent(record_id)}`,
          { method: "DELETE" },
        );
        return toolResult(data ?? { deleted: true, domain, record_id });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "set_dns_record_cloud",
    {
      title: "Toggle DNS record cloud (CDN proxy)",
      description:
        "Enable or disable ArvanCloud CDN proxying (cloud icon) for one DNS record. Switching between proxied and DNS-only changes whether traffic traverses edge WAF/SSL/caching or hits the origin IP directly. Obtain exact record_id from list_dns_records.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        record_id: RecordIdSchema,
        cloud: z.boolean().describe("True to proxy traffic through ArvanCloud CDN; false for DNS-only resolution"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, record_id, cloud }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/dns-records/${encodeURIComponent(record_id)}/cloud`,
          { method: "PUT", body: { cloud } },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "export_dns_zone",
    {
      title: "Export DNS zone",
      description:
        "Export a domain's DNS records as a BIND-style zone file. Returns `{ domain, zone }` text when the API responds with plain text, or `{ domain, data }` for JSON payloads. Useful for backups before update_dns_record, delete_dns_record, or import_dns_zone.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest<string | unknown>(
          `domains/${encodeURIComponent(domain)}/dns-records/export`,
          { method: "GET", idempotent: true, accept: "text" },
        );
        return toolResult(
          typeof data === "string" ? { domain, zone: data } : { domain, data },
        );
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "import_dns_zone",
    {
      title: "Import DNS zone (BIND)",
      description:
        "Import a BIND-style zone file into a domain via multipart upload (`f_zone_file`). May create many live DNS records at once; confirm with the user and back up with export_dns_zone first.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        zone_file: z
          .string()
          .min(1)
          .describe("Full BIND zone file text contents to upload as multipart field f_zone_file"),
        filename: z
          .string()
          .optional()
          .describe("Optional upload filename (defaults to zone.txt)"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, zone_file, filename }) => {
      try {
        const form = new FormData();
        form.append(
          "f_zone_file",
          new Blob([zone_file], { type: "text/plain" }),
          filename?.trim() || "zone.txt",
        );
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/dns-records/import`,
          { method: "POST", formData: form },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
