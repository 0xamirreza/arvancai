import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "./helpers.js";
import { toolError, toolResult } from "./helpers.js";
import { DomainNameSchema } from "../schemas/common.js";

export function registerDomainTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_domains",
    {
      title: "List CDN domains",
      description:
        "List all domains registered in the ArvanCloud CDN account. Returns domain entries with status and configuration metadata. Use the returned domain names with get_domain, list_dns_records, or other domain-scoped tools.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        const data = await ctx.client.cdnRequest("domains", { method: "GET", idempotent: true });
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "get_domain",
    {
      title: "Get CDN domain",
      description:
        "Get configuration and activation details for one CDN domain. Returns domain metadata including plan and nameserver state. Obtain exact domain names from list_domains; returns a not_found error if the domain is not in the account.",
      inputSchema: z.object({
        domain: DomainNameSchema,
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}`, {
          method: "GET",
          idempotent: true,
        });
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "register_domain",
    {
      title: "Register CDN domain",
      description:
        "Register a new domain for ArvanCloud CDN and DNS service. Modifies account state by provisioning the domain for full NS delegation or partial CNAME setup. Follow with check_domain_nameservers after updating nameservers at the registrar.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        domain_type: z
          .enum(["full", "partial"])
          .describe("Setup mode: full for NS delegation, partial for CNAME setup"),
        plan_level: z
          .number()
          .int()
          .min(1)
          .max(3)
          .optional()
          .describe("Optional plan level (1=basic, 2=growth, 3=professional) when used for partial setup"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const body: Record<string, unknown> = {
          domain: args.domain,
          domain_type: args.domain_type,
        };
        if (args.plan_level !== undefined) body.plan_level = args.plan_level;
        const data = await ctx.client.cdnRequest("domains/dns-service", {
          method: "POST",
          body,
        });
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "set_domain_plan",
    {
      title: "Set CDN domain plan",
      description:
        "Change the CDN plan level for an existing domain. May affect available features (such as high-request IP reports on Professional+ plans) and billing. Inspect the current domain state with get_domain before changing plans.",
      inputSchema: z.object({
        domain: DomainNameSchema,
        plan_level: z
          .union([z.literal(1), z.literal(2), z.literal(3), z.string()])
          .describe("Target plan level: 1 (basic), 2 (growth), 3 (professional), or API plan string"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain, plan_level }) => {
      try {
        const data = await ctx.client.cdnRequest(`domains/${encodeURIComponent(domain)}/plan`, {
          method: "PUT",
          body: { plan_level },
        });
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "check_domain_nameservers",
    {
      title: "Check domain nameservers",
      description:
        "Verify whether a domain's delegated NS keys are active on ArvanCloud. Returns the nameserver check status without modifying configuration. Use this after register_domain, set_domain_nameservers, or use_optional_nameservers to confirm activation.",
      inputSchema: z.object({ domain: DomainNameSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ domain }) => {
      try {
        const data = await ctx.client.cdnRequest(
          `domains/${encodeURIComponent(domain)}/ns-keys/check`,
          { method: "GET", idempotent: true },
        );
        return toolResult(data);
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
