import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import {
  S3Client,
  ListBucketsCommand,
  CreateBucketCommand,
  DeleteBucketCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
} from "@aws-sdk/client-s3";
import { toolError, toolResult, assertWritable } from "./helpers.js";
import type { ArvanCloudConfig } from "../client/auth.js";
import { ArvanCloudError } from "../client/errors.js";

function makeS3ClientFactory(config: ArvanCloudConfig): () => S3Client {
  let cached: S3Client | undefined;
  let cachedKey: string | undefined;
  return () => {
    if (!config.s3AccessKeyId || !config.s3SecretAccessKey) {
      throw new Error(
        "Object Storage requires ARVANCLOUD_S3_ACCESS_KEY_ID and ARVANCLOUD_S3_SECRET_ACCESS_KEY (HMAC/Access+Secret from Machine User / Object Storage). See FA machine-user + SDK credentials docs.",
      );
    }
    const key = `${config.s3Endpoint}|${config.s3Region || "default"}|${config.s3AccessKeyId}|${config.s3SecretAccessKey}`;
    if (!cached || cachedKey !== key) {
      cached = new S3Client({
        region: config.s3Region || "default",
        endpoint: config.s3Endpoint,
        forcePathStyle: true,
        credentials: {
          accessKeyId: config.s3AccessKeyId,
          secretAccessKey: config.s3SecretAccessKey,
        },
      });
      cachedKey = key;
    }
    return cached;
  };
}

async function streamToString(body: unknown, maxBytes: number): Promise<string> {
  if (!body) return "";
  if (typeof body === "string") {
    const byteLen = Buffer.byteLength(body, "utf8");
    if (byteLen > maxBytes) {
      throw new ArvanCloudError(
        "validation",
        `Object size ${byteLen} exceeds max_bytes=${maxBytes}.`,
      );
    }
    return body;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for await (const chunk of body as any) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      if (typeof (body as { destroy?: () => void }).destroy === "function") {
        (body as { destroy: () => void }).destroy();
      }
      throw new ArvanCloudError(
        "validation",
        `Object stream exceeded max_bytes=${maxBytes}. Aborted read to protect memory/context.`,
      );
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const BucketSchema = z
  .string()
  .min(1)
  .describe("Exact Object Storage bucket name (from list_buckets)");

const ObjectKeySchema = z
  .string()
  .min(1)
  .describe("Exact object key path within the bucket (from list_objects)");

/**
 * Object Storage tools: S3-compatible bucket/object operations plus
 * Storage management API (storage.arvanapis.ir/v1) reads.
 */
export function registerObjectStorageTools(
  server: McpServer,
  opts: { config: ArvanCloudConfig; apiRequest: (url: string, init: { method: string }) => Promise<unknown> },
): void {
  const requireS3 = makeS3ClientFactory(opts.config);

  server.registerTool(
    "list_buckets",
    {
      title: "List Object Storage buckets",
      description:
        "List Object Storage buckets accessible via S3 HMAC credentials. Returns bucket names and creation dates; requires ARVANCLOUD_S3_ACCESS_KEY_ID and ARVANCLOUD_S3_SECRET_ACCESS_KEY. Use list_storage_api_buckets for the Machine-User management API instead.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        const s3 = requireS3();
        const out = await s3.send(new ListBucketsCommand({}));
        return toolResult({
          buckets: (out.Buckets ?? []).map((b) => ({
            name: b.Name,
            creation_date: b.CreationDate,
          })),
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "create_bucket",
    {
      title: "Create Object Storage bucket",
      description:
        "Create a new Object Storage bucket using S3 HMAC credentials. Returns bucket location and request metadata; setting acl to public-read exposes objects publicly. Verify bucket names with list_buckets first.",
      inputSchema: z.object({
        bucket: z
          .string()
          .min(1)
          .describe("Globally unique Object Storage bucket name to create"),
        acl: z
          .enum(["private", "public-read"])
          .optional()
          .describe("Optional bucket ACL: private or public-read"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ bucket, acl }) => {
      try {
        assertWritable({ readOnly: opts.config.readOnly });
        const s3 = requireS3();
        const out = await s3.send(
          new CreateBucketCommand({
            Bucket: bucket,
            ...(acl ? { ACL: acl } : {}),
          }),
        );
        return toolResult({ bucket, location: out.Location, metadata: out.$metadata });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "head_bucket",
    {
      title: "Check bucket exists",
      description:
        "Check whether an Object Storage bucket exists and is accessible via S3 HMAC credentials. Returns `{ bucket, exists: true }` on success or an error if missing or unauthorized. Obtain bucket names from list_buckets.",
      inputSchema: z.object({ bucket: BucketSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ bucket }) => {
      try {
        const s3 = requireS3();
        await s3.send(new HeadBucketCommand({ Bucket: bucket }));
        return toolResult({ bucket, exists: true });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "delete_bucket",
    {
      title: "Delete Object Storage bucket",
      description:
        "Permanently delete an empty Object Storage bucket via S3 HMAC credentials. Fails if the bucket still contains objects; check contents with list_objects and remove them with delete_object first.",
      inputSchema: z.object({ bucket: BucketSchema }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ bucket }) => {
      try {
        assertWritable({ readOnly: opts.config.readOnly });
        const s3 = requireS3();
        await s3.send(new DeleteBucketCommand({ Bucket: bucket }));
        return toolResult({ deleted: true, bucket });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_objects",
    {
      title: "List objects in a bucket",
      description:
        "List objects inside an Object Storage bucket using S3 ListObjectsV2. Returns object keys, sizes, ETags, timestamps, and pagination tokens (`is_truncated`, `next_continuation_token`). Use returned keys with head_object, get_object_text, or delete_object.",
      inputSchema: z.object({
        bucket: BucketSchema,
        prefix: z.string().optional().describe("Optional key prefix filter (e.g. logs/2026/)"),
        max_keys: z
          .number()
          .int()
          .positive()
          .max(1000)
          .optional()
          .describe("Maximum number of object keys to return per page (1–1000)"),
        continuation_token: z
          .string()
          .optional()
          .describe("Pagination token from a previous list_objects response (next_continuation_token)"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const s3 = requireS3();
        const out = await s3.send(
          new ListObjectsV2Command({
            Bucket: args.bucket,
            Prefix: args.prefix,
            MaxKeys: args.max_keys,
            ContinuationToken: args.continuation_token,
          }),
        );
        return toolResult({
          bucket: args.bucket,
          contents: (out.Contents ?? []).map((o) => ({
            key: o.Key,
            size: o.Size,
            last_modified: o.LastModified,
            etag: o.ETag,
          })),
          is_truncated: out.IsTruncated,
          next_continuation_token: out.NextContinuationToken,
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "head_object",
    {
      title: "Head object metadata",
      description:
        "Fetch metadata for one Object Storage object without downloading its body. Returns content length, content type, ETag, last modified timestamp, and custom metadata. Obtain exact bucket and key values from list_buckets and list_objects.",
      inputSchema: z.object({
        bucket: BucketSchema,
        key: ObjectKeySchema,
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ bucket, key }) => {
      try {
        const s3 = requireS3();
        const out = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return toolResult({
          bucket,
          key,
          content_length: out.ContentLength,
          content_type: out.ContentType,
          etag: out.ETag,
          last_modified: out.LastModified,
          metadata: out.Metadata,
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_object_text",
    {
      title: "Download object as text (size-capped)",
      description:
        "Download a text-oriented Object Storage object as UTF-8 text. Enforces max_bytes both via HeadObject and while streaming (aborting oversized streams) to protect context and memory. Use head_object first if object size is unknown.",
      inputSchema: z.object({
        bucket: BucketSchema,
        key: ObjectKeySchema,
        max_bytes: z
          .number()
          .int()
          .positive()
          .max(2_000_000)
          .optional()
          .describe("Maximum bytes to read before aborting (1–2,000,000; defaults to 262,144)"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ bucket, key, max_bytes }) => {
      try {
        const lim = max_bytes ?? 262_144;
        const s3 = requireS3();
        const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        if ((head.ContentLength ?? 0) > lim) {
          return toolError(
            new Error(
              `Object size ${head.ContentLength} exceeds max_bytes=${lim}. Use head_object or raise max_bytes cautiously.`,
            ),
          );
        }
        const out = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        const text = await streamToString(out.Body, lim);
        return toolResult({ bucket, key, content_type: out.ContentType, body_text: text });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "put_object_text",
    {
      title: "Upload text object",
      description:
        "Upload a UTF-8 string body as an object in an Object Storage bucket via S3 HMAC credentials. Overwrites any existing object with the same key; setting acl to public-read makes the object publicly readable. Intended for text content only.",
      inputSchema: z.object({
        bucket: BucketSchema,
        key: z.string().min(1).describe("Destination object key path within the bucket"),
        body: z.string().describe("UTF-8 string content to store as the object body"),
        content_type: z
          .string()
          .optional()
          .describe("Optional MIME content type (defaults to text/plain; charset=utf-8)"),
        acl: z
          .enum(["private", "public-read"])
          .optional()
          .describe("Optional object ACL: private or public-read"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        assertWritable({ readOnly: opts.config.readOnly });
        const s3 = requireS3();
        const out = await s3.send(
          new PutObjectCommand({
            Bucket: args.bucket,
            Key: args.key,
            Body: args.body,
            ContentType: args.content_type ?? "text/plain; charset=utf-8",
            ...(args.acl ? { ACL: args.acl } : {}),
          }),
        );
        return toolResult({ bucket: args.bucket, key: args.key, etag: out.ETag });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "delete_object",
    {
      title: "Delete object",
      description:
        "Permanently delete a single object from an Object Storage bucket via S3 HMAC credentials. Irreversibly removes that exact key; operates on one object only. Verify bucket and key via list_objects before calling.",
      inputSchema: z.object({
        bucket: BucketSchema,
        key: ObjectKeySchema,
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ bucket, key }) => {
      try {
        assertWritable({ readOnly: opts.config.readOnly });
        const s3 = requireS3();
        await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
        return toolResult({ deleted: true, bucket, key });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_bucket_metrics",
    {
      title: "Get Object Storage bucket metrics",
      description:
        "Get usage and request metrics for one Object Storage bucket via the Storage management API (storage.arvanapis.ir/v1). Uses Machine User API key auth rather than S3 HMAC credentials. Obtain exact bucket names from list_storage_api_buckets or list_buckets.",
      inputSchema: z.object({ bucket: BucketSchema }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ bucket }) => {
      try {
        const base = opts.config.storageApiBaseUrl.replace(/\/$/, "");
        const data = await opts.apiRequest(`${base}/buckets/${encodeURIComponent(bucket)}/metrics`, {
          method: "GET",
        });
        return toolResult(data);
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "list_storage_api_buckets",
    {
      title: "List buckets via Storage management API",
      description:
        "List Object Storage buckets via the Storage management API (storage.arvanapis.ir/v1) using Machine User API key auth. Supports filtering by ownership status and pagination; use list_buckets for S3 HMAC credentials instead.",
      inputSchema: z.object({
        status: z
          .enum(["all", "shared", "owned"])
          .optional()
          .describe("Ownership filter: all, shared, or owned"),
        page: z.number().int().positive().optional().describe("1-based page number to retrieve"),
        perPage: z.number().int().positive().optional().describe("Number of bucket entries per page"),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async (args) => {
      try {
        const base = opts.config.storageApiBaseUrl.replace(/\/$/, "");
        const q = new URLSearchParams();
        if (args.status) q.set("status", args.status);
        if (args.page !== undefined) q.set("page", String(args.page));
        if (args.perPage !== undefined) q.set("perPage", String(args.perPage));
        const qs = q.toString();
        const data = await opts.apiRequest(`${base}/buckets${qs ? `?${qs}` : ""}`, {
          method: "GET",
        });
        return toolResult(data);
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    "get_storage_report",
    {
      title: "Get Object Storage usage report",
      description:
        "Get the account-wide Object Storage usage report via the Storage management API (storage.arvanapis.ir/v1). Uses Machine User API key auth rather than S3 HMAC credentials. Use get_bucket_metrics for per-bucket data instead.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        const base = opts.config.storageApiBaseUrl.replace(/\/$/, "");
        const data = await opts.apiRequest(`${base}/reports/storage`, { method: "GET" });
        return toolResult(data);
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
