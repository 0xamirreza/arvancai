import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { DomainNameSchema } from "../schemas/common.js";

/** Verified from offline FA: cdn/dns-records/dnssec, change-default-ns, acceleration, security/* */
export function registerOfflineEnrichedCdnTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "get_dnssec",
    {
      title: "Get DNSSEC status",
      description:
        "Get the current DNSSEC enablement and configuration status for a CDN domain. Returns DNSSEC state without modifying the zone. Read this before calling update_dnssec.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/dns-records/dnssec`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "update_dnssec",
    {
      title: "Enable or disable DNSSEC",
      description:
        "Enable or disable DNSSEC signing for a CDN domain. Changes DNS validation state; ensure DS records at the domain registrar stay synchronized or DNS resolution can fail. Check current status with get_dnssec first.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        enable: z.boolean().describe("True to enable DNSSEC signing; false to disable it"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, enable }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/dns-records/dnssec/actions`,
          { method: "PUT", body: { enable } },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "set_domain_nameservers",
    {
      title: "Set custom domain nameservers",
      description:
        "Assign custom NS keys for a CDN domain. Updating nameserver assignment affects zone delegation; follow with check_domain_nameservers after updating records at the registrar. Use use_optional_nameservers to switch to ArvanCloud optional NS keys instead.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        ns_keys: z
          .array(z.string().min(1))
          .min(1)
          .describe("Non-empty list of custom nameserver hostnames to assign to the domain"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, ns_keys }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/ns-keys`,
          { method: "PUT", body: { ns_keys } },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "use_optional_nameservers",
    {
      title: "Switch to optional ArvanCloud NS keys",
      description:
        "Switch a CDN domain to ArvanCloud's optional nameserver keys (.net/.com style). Changes the assigned NS pair for the domain; verify activation afterwards with check_domain_nameservers.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/ns-keys/use-optional-keys`,
          { method: "POST", body: {} },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "get_acceleration",
    {
      title: "Get CDN acceleration settings",
      description:
        "Get asset optimization and acceleration settings for a CDN domain. Returns the current optimization state and enabled extensions. Inspect this before calling update_acceleration.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/acceleration`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "update_acceleration",
    {
      title: "Update CDN acceleration settings",
      description:
        "Patch CDN asset acceleration settings (such as CSS/JS optimization) for a domain. Alters how edge nodes optimize matching static assets; returns an error if neither status nor extensions is provided. Read current state with get_acceleration first.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        status: z.enum(["on", "off"]).optional().describe("Acceleration toggle: on or off"),
        extensions: z
          .array(z.string())
          .optional()
          .describe("File extensions to optimize (e.g. [\"css\", \"js\"])"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const { domain, ...patch } = args;
        const body: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(patch)) if (v !== undefined) body[k] = v;
        if (!Object.keys(body).length) return toolError(new Error("Provide status and/or extensions"));
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/acceleration`,
          { method: "PATCH", body },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "update_image_resize",
    {
      title: "Update image resize settings",
      description:
        "Enable or disable edge image resizing for a CDN domain. Changes how image transformation requests are handled at the edge.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        status: z.enum(["on", "off"]).describe("Image resize toggle: on or off"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, status }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/image-resize`,
          { method: "PATCH", body: { status } },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "update_ddos_protection_mode",
    {
      title: "Update DDoS protection mode",
      description:
        "Patch DDoS protection challenge mode for a CDN domain (calls /ddos). Changes the challenge presented to visitors (e.g. cookie, javascript, recaptcha, captcha), which can affect non-browser clients and APIs.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        protection_mode: z
          .string()
          .describe("DDoS challenge mode: cookie, javascript, recaptcha, or captcha"),
        captcha_service: z
          .string()
          .optional()
          .describe("Optional captcha provider identifier when using captcha challenge mode"),
        ttl: z
          .number()
          .optional()
          .describe("Challenge clearance TTL duration in seconds"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const body: Record<string, unknown> = { protection_mode: args.protection_mode };
        if (args.captcha_service !== undefined) body.captcha_service = args.captcha_service;
        if (args.ttl !== undefined) body.ttl = args.ttl;
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(args.domain)}/ddos`,
          { method: "PATCH", body },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "update_waf_mode",
    {
      title: "Update WAF mode",
      description:
        "Set Web Application Firewall (WAF) operating mode for a CDN domain (calls /waf). Setting mode to protect blocks matching requests immediately; use detect first to observe false positives before blocking.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        mode: z
          .enum(["off", "detect", "protect"])
          .describe("WAF mode: off (disabled), detect (log only), or protect (actively block)"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, mode }) => {
      try {
        const data = await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/waf`, {
          method: "PATCH",
          body: { mode },
        });
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "update_origin_connection_settings",
    {
      title: "Update origin / load-balancer connection settings",
      description:
        "Patch origin connection and load-balancer settings for a CDN domain. Changes how edge nodes connect to, keep alive, and fail over against upstream origin servers; returns an error if no fields are provided.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        protocol: z
          .enum(["http", "https", "auto"])
          .optional()
          .describe("Origin connection protocol: http, https, or auto"),
        method: z
          .string()
          .optional()
          .describe("Load-balancing distribution method string"),
        keepalive: z
          .string()
          .optional()
          .describe("Upstream keepalive configuration value"),
        max_fails: z
          .number()
          .optional()
          .describe("Maximum failed attempts before marking an origin unavailable"),
        fail_timeout: z
          .string()
          .optional()
          .describe("Time window for tracking failures and temporary origin exclusion"),
        next_upstream_tcp: z
          .string()
          .optional()
          .describe("Conditions under which edge retries the next upstream origin over TCP"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const { domain, ...patch } = args;
        const body: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(patch)) if (v !== undefined) body[k] = v;
        if (!Object.keys(body).length) return toolError(new Error("Provide at least one settings field"));
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/load-balancers/settings`,
          { method: "PATCH", body },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
