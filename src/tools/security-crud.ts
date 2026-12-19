import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { DomainNameSchema } from "../schemas/common.js";

const RuleIdSchema = z
  .string()
  .min(1)
  .describe("Exact rule ID obtained from list_firewall_rules or list_rate_limit_rules — never invent or guess IDs");

/** Firewall and Rate Limit CRUD tools. */
export function registerSecurityCrudTools(server: McpServer, ctx: ToolContext): void {
  // ---- Firewall settings ----
  server.registerTool(
    "get_firewall_settings",
    {
      title: "Get CDN firewall settings",
      description:
        "Get global firewall settings for a CDN domain. Returns domain-level firewall flags such as skip_global_firewall. Read this before calling update_firewall_settings.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        return toolResult(
          await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/firewall/settings`, {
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
    "update_firewall_settings",
    {
      title: "Update CDN firewall settings",
      description:
        "Patch domain-level firewall settings on ArvanCloud CDN. Modifies firewall evaluation behavior for incoming traffic; returns an error if no fields are provided. Inspect current values with get_firewall_settings first.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        skip_global_firewall: z
          .boolean()
          .optional()
          .describe("True to bypass ArvanCloud global firewall rules for this domain"),
        settings: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("Additional verified firewall settings fields to include in the PATCH body"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const body: Record<string, unknown> = { ...(args.settings ?? {}) };
        if (args.skip_global_firewall !== undefined) body.skip_global_firewall = args.skip_global_firewall;
        if (!Object.keys(body).length) return toolError(new Error("Provide at least one settings field"));
        return toolResult(
          await ctx.client.cdnRequest(`domains/${encodeURIComponent(args.domain)}/firewall/settings`, {
            method: "PATCH",
            body,
          }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  // ---- Firewall rules CRUD ----
  server.registerTool(
    "list_firewall_rules",
    {
      title: "List CDN firewall rules",
      description:
        "List all custom firewall rules configured for a CDN domain. Returns rules with exact IDs, actions, filter expressions, and enabled state. Call this first to obtain rule_id values for get_firewall_rule, update_firewall_rule, delete_firewall_rule, or reprioritize_firewall_rules.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        return toolResult(
          await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/firewall/rules`, {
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
    "get_firewall_rule",
    {
      title: "Get CDN firewall rule",
      description:
        "Get details of one custom CDN firewall rule by ID. Returns the rule's filter expression, action, and metadata; returns not_found if the ID does not exist. Obtain exact rule_id values from list_firewall_rules.",
      inputSchema: z.object({ domain: DomainNameSchema, rule_id: RuleIdSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, rule_id }) => {
      try {
        return toolResult(
          await ctx.client.cdnRequest(
            `domains/${encodeURIComponent(domain)}/firewall/rules/${encodeURIComponent(rule_id)}`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "create_firewall_rule",
    {
      title: "Create CDN firewall rule",
      description:
        "Create a custom firewall rule on a CDN domain. Immediately affects matching edge traffic when enabled; verify filter_expr carefully and check existing rule order with list_firewall_rules first.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        name: z.string().min(1).describe("Human-readable firewall rule name"),
        note: z.string().optional().describe("Optional operator note describing the rule's purpose"),
        is_enabled: z.boolean().optional().describe("True to activate the rule immediately; false to create it disabled"),
        action: z.string().describe("Rule action: allow, deny, challenge, or bypass"),
        action_details: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("Optional action-specific parameters object required by the chosen action"),
        filter_expr: z.string().min(1).describe("Firewall filter expression matching target requests"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const body: Record<string, unknown> = {
          name: args.name,
          action: args.action,
          filter_expr: args.filter_expr,
        };
        if (args.note !== undefined) body.note = args.note;
        if (args.is_enabled !== undefined) body.is_enabled = args.is_enabled;
        if (args.action_details !== undefined) body.action_details = args.action_details;
        return toolResult(
          await ctx.client.cdnRequest(`domains/${encodeURIComponent(args.domain)}/firewall/rules`, {
            method: "POST",
            body,
          }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "update_firewall_rule",
    {
      title: "Update CDN firewall rule",
      description:
        "Patch an existing custom CDN firewall rule by ID. Alters live edge filtering behavior; returns an error if no fields are provided. Obtain rule_id from list_firewall_rules and inspect the rule with get_firewall_rule first.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        rule_id: RuleIdSchema,
        name: z.string().optional().describe("Updated firewall rule name"),
        note: z.string().optional().describe("Updated operator note"),
        is_enabled: z.boolean().optional().describe("True to enable or false to disable the rule"),
        action: z.string().optional().describe("Updated rule action: allow, deny, challenge, or bypass"),
        action_details: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("Updated action-specific parameters object"),
        filter_expr: z.string().optional().describe("Updated firewall filter expression"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const { domain, rule_id, ...rest } = args;
        const body: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(rest)) if (v !== undefined) body[k] = v;
        if (!Object.keys(body).length) return toolError(new Error("Provide fields to update"));
        return toolResult(
          await ctx.client.cdnRequest(
            `domains/${encodeURIComponent(domain)}/firewall/rules/${encodeURIComponent(rule_id)}`,
            { method: "PATCH", body },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "delete_firewall_rule",
    {
      title: "Delete CDN firewall rule",
      description:
        "Permanently delete a single custom CDN firewall rule by ID. Irreversibly removes edge filtering enforcement for that rule; operates on one exact rule only. Verify rule_id via list_firewall_rules before calling.",
      inputSchema: z.object({ domain: DomainNameSchema, rule_id: RuleIdSchema }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ domain, rule_id }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/firewall/rules/${encodeURIComponent(rule_id)}`,
          { method: "DELETE" },
        );
        return toolResult(data ?? { deleted: true, domain, rule_id });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "reprioritize_firewall_rules",
    {
      title: "Reprioritize CDN firewall rules",
      description:
        "Reorder execution priority of custom CDN firewall rules on a domain. Changing rule order alters which allow/deny action matches traffic first. Inspect current rules with list_firewall_rules before submitting the priority payload.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        body: z
          .record(z.string(), z.unknown())
          .describe("Priority reordering payload matching ArvanCloud's firewall reprioritize API schema"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, body }) => {
      try {
        return toolResult(
          await ctx.client.cdnRequest(
            `domains/${encodeURIComponent(domain)}/firewall/actions/reprioritize`,
            { method: "POST", body },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  // ---- Rate limit ----
  server.registerTool(
    "get_rate_limit_settings",
    {
      title: "Get rate-limit settings",
      description:
        "Get domain-level rate-limit settings for a CDN domain. Returns global rate-limiting configuration flags. Read this before calling update_rate_limit_settings.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        return toolResult(
          await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/rate-limit/settings`, {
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
    "update_rate_limit_settings",
    {
      title: "Update rate-limit settings",
      description:
        "Patch domain-level rate-limit settings on ArvanCloud CDN. Alters global rate-limiting behavior for incoming traffic. Inspect current values with get_rate_limit_settings before updating.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        settings: z
          .record(z.string(), z.unknown())
          .describe("Rate-limit settings patch object matching ArvanCloud's API schema"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, settings }) => {
      try {
        return toolResult(
          await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/rate-limit/settings`, {
            method: "PATCH",
            body: settings,
          }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_rate_limit_rules",
    {
      title: "List rate-limit rules",
      description:
        "List all rate-limit rules configured for a CDN domain. Returns each rule's exact ID, URL pattern, rate thresholds, and enabled state. Call this first to obtain rule_id values for get_rate_limit_rule, update_rate_limit_rule, delete_rate_limit_rule, or reprioritize_rate_limit_rules.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        return toolResult(
          await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/rate-limit/rules`, {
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
    "get_rate_limit_rule",
    {
      title: "Get rate-limit rule",
      description:
        "Get details of one CDN rate-limit rule by ID. Returns thresholds, URL pattern, actions, and metadata; returns not_found if the ID does not exist. Obtain exact rule_id values from list_rate_limit_rules.",
      inputSchema: z.object({ domain: DomainNameSchema, rule_id: RuleIdSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, rule_id }) => {
      try {
        return toolResult(
          await ctx.client.cdnRequest(
            `domains/${encodeURIComponent(domain)}/rate-limit/rules/${encodeURIComponent(rule_id)}`,
            { method: "GET", idempotent: true },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "create_rate_limit_rule",
    {
      title: "Create rate-limit rule",
      description:
        "Create a rate-limit rule on a CDN domain. Begins throttling or blocking requests matching url_pattern when enabled; review existing rules with list_rate_limit_rules first to avoid unintended lockouts.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        url_pattern: z.string().min(1).describe("URL path pattern targeted by the rate-limit rule"),
        rate: z.number().describe("Maximum requests allowed per time_duration window"),
        time_duration: z.number().describe("Evaluation window length in seconds"),
        is_enabled: z.boolean().optional().describe("True to activate the rule immediately; false to keep it disabled"),
        description: z.string().optional().describe("Optional human-readable description of the rule"),
        exclude_sources: z.array(z.string()).optional().describe("Optional source IPs/CIDRs exempt from this rule"),
        burst: z.number().optional().describe("Optional burst request allowance above rate"),
        block_duration: z.number().optional().describe("Duration in seconds to enforce the block action after exceeding the limit"),
        allowed_methods: z.array(z.string()).optional().describe("HTTP methods subject to this rule (e.g. GET, POST)"),
        action: z.string().optional().describe("Action triggered when rate limit is exceeded"),
        action_details: z.record(z.string(), z.unknown()).optional().describe("Optional action-specific parameters object"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const { domain, ...rest } = args;
        const body: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(rest)) if (v !== undefined) body[k] = v;
        return toolResult(
          await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/rate-limit/rules`, {
            method: "POST",
            body,
          }),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "update_rate_limit_rule",
    {
      title: "Update rate-limit rule",
      description:
        "Patch an existing CDN rate-limit rule by ID. Alters live throttling or blocking thresholds; returns an error if no fields are provided. Obtain rule_id from list_rate_limit_rules and inspect with get_rate_limit_rule first.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        rule_id: RuleIdSchema,
        url_pattern: z.string().optional().describe("Updated URL path pattern targeted by the rule"),
        rate: z.number().optional().describe("Updated maximum requests allowed per time_duration"),
        time_duration: z.number().optional().describe("Updated evaluation window length in seconds"),
        is_enabled: z.boolean().optional().describe("True to enable or false to disable the rule"),
        description: z.string().optional().describe("Updated human-readable description"),
        exclude_sources: z.array(z.string()).optional().describe("Updated exempt source IPs/CIDRs"),
        burst: z.number().optional().describe("Updated burst request allowance"),
        block_duration: z.number().optional().describe("Updated block duration in seconds"),
        allowed_methods: z.array(z.string()).optional().describe("Updated list of HTTP methods"),
        action: z.string().optional().describe("Updated action triggered on threshold breach"),
        action_details: z.record(z.string(), z.unknown()).optional().describe("Updated action-specific parameters object"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const { domain, rule_id, ...rest } = args;
        const body: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(rest)) if (v !== undefined) body[k] = v;
        if (!Object.keys(body).length) return toolError(new Error("Provide fields to update"));
        return toolResult(
          await ctx.client.cdnRequest(
            `domains/${encodeURIComponent(domain)}/rate-limit/rules/${encodeURIComponent(rule_id)}`,
            { method: "PATCH", body },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "delete_rate_limit_rule",
    {
      title: "Delete rate-limit rule",
      description:
        "Permanently delete a single CDN rate-limit rule by ID. Irreversibly removes throttling protection for that rule; operates on one exact rule only. Verify rule_id via list_rate_limit_rules before calling.",
      inputSchema: z.object({ domain: DomainNameSchema, rule_id: RuleIdSchema }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ domain, rule_id }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/rate-limit/rules/${encodeURIComponent(rule_id)}`,
          { method: "DELETE" },
        );
        return toolResult(data ?? { deleted: true, domain, rule_id });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "reprioritize_rate_limit_rules",
    {
      title: "Reprioritize rate-limit rules",
      description:
        "Reorder execution priority of rate-limit rules on a CDN domain. Changing order alters which rule matches overlapping URL patterns first. Inspect current rules with list_rate_limit_rules before submitting the priority payload.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        body: z
          .record(z.string(), z.unknown())
          .describe("Priority reordering payload matching ArvanCloud's rate-limit reprioritize API schema"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, body }) => {
      try {
        return toolResult(
          await ctx.client.cdnRequest(
            `domains/${encodeURIComponent(domain)}/rate-limit/actions/reprioritize`,
            { method: "POST", body },
          ),
        );
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
