import { z } from "zod";

/** Domain name used in CDN path segments — no protocol/path. */
export const DomainNameSchema = z
  .string()
  .min(1)
  .max(253)
  .regex(/^(?=.{1,253}$)(?!-)[A-Za-z0-9-]{1,63}(?<!-)(\.(?!-)[A-Za-z0-9-]{1,63}(?<!-))*$/, {
    message: "Invalid domain name",
  })
  .describe("Apex or registered CDN domain name without protocol or path (e.g. example.com)");

/** Exact record id from list/get — format not fully documented; never invent. */
export const RecordIdSchema = z
  .string()
  .min(1)
  .describe("Exact DNS record ID obtained from list_dns_records — never invent or guess IDs");

export const DnsRecordTypeSchema = z
  .enum([
    "A",
    "AAAA",
    "CNAME",
    "ANAME",
    "NS",
    "MX",
    "SRV",
    "TXT",
    "CAA",
    "TLSA",
    "PTR",
  ])
  .describe("DNS record type: A, AAAA, CNAME, ANAME, NS, MX, SRV, TXT, CAA, TLSA, or PTR");

export const IpFilterModeSchema = z
  .object({
    count: z
      .enum(["single", "multi"])
      .optional()
      .describe("IP selection count mode: single or multi"),
    geo_filter: z
      .string()
      .optional()
      .describe("Geographic IP filtering mode"),
    order: z
      .string()
      .optional()
      .describe("Ordering strategy for returned record IPs"),
  })
  .optional()
  .describe("Optional IP filter configuration for multi-IP DNS records");

export const CreateDnsRecordSchema = z.object({
  domain: DomainNameSchema,
  type: DnsRecordTypeSchema,
  name: z
    .string()
    .min(1)
    .max(253)
    .describe("Record host name relative to the zone (e.g. @ for apex, www, or _acme-challenge)"),
  value: z
    .unknown()
    .describe("Type-specific record value payload matching ArvanCloud DNS schema for the chosen type (e.g. [{ ip: \"1.2.3.4\", country: \"\" }] for A)"),
  ttl: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Record TTL in seconds (positive integer)"),
  cloud: z
    .boolean()
    .optional()
    .describe("True to proxy traffic through ArvanCloud CDN; false for DNS-only resolution"),
  upstream_https: z
    .string()
    .optional()
    .describe("Upstream protocol mode when proxied through ArvanCloud CDN"),
  ip_filter_mode: IpFilterModeSchema,
  matching_type: z
    .string()
    .optional()
    .describe("TLSA matching_type field (applicable to TLSA records)"),
  selector: z
    .string()
    .optional()
    .describe("TLSA selector field (applicable to TLSA records)"),
  usage: z
    .string()
    .optional()
    .describe("TLSA usage field (applicable to TLSA records)"),
});

export const UpdateDnsRecordSchema = CreateDnsRecordSchema.extend({
  record_id: RecordIdSchema,
});

export const CacheStatusSchema = z
  .enum(["off", "uri", "query_string"])
  .describe("CDN caching mode: off, uri, or query_string");

export const PurgeCacheSchema = z
  .object({
    domain: DomainNameSchema,
    purge: z
      .enum(["all", "individual"])
      .describe("Purge scope: all clears the entire domain cache; individual purges only purge_urls"),
    purge_urls: z
      .array(z.string().url())
      .optional()
      .describe("Absolute URLs to purge; required and non-empty when purge=individual, forbidden when purge=all"),
  })
  .superRefine((val, ctx) => {
    if (val.purge === "individual") {
      if (!val.purge_urls || val.purge_urls.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "purge_urls is required and must be non-empty when purge=individual",
          path: ["purge_urls"],
        });
      }
    }
    if (val.purge === "all" && val.purge_urls && val.purge_urls.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Do not pass purge_urls when purge=all (refuses ambiguous broad+scoped purge)",
        path: ["purge_urls"],
      });
    }
  });

/** Strict identifier for ArvanCloud region/zone slugs (e.g. ir-thr-c2, ir-tbz-sh1). */
export const REGION_OR_ZONE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;

export const RegionSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(REGION_OR_ZONE_RE, {
    message: "Invalid region id (expected alphanumeric slug like ir-thr-c2)",
  })
  .describe("ArvanCloud data center region slug (e.g. ir-thr-c2)");

export const ZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(REGION_OR_ZONE_RE, {
    message: "Invalid zone id (expected alphanumeric slug like ir-tbz-sh1)",
  })
  .describe("ArvanCloud CaaS zone identifier (e.g. ir-tbz-sh1 or ir-thr-ba1)");
