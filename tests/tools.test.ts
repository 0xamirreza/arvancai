import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { Client } from "@modelcontextprotocol/client";
import { createServer } from "../src/server/create-server.js";

async function connectTestClient(envOverrides: Record<string, string> = {}) {
  const server = await createServer({
    ARVANCLOUD_API_KEY: "test-key",
    ARVANCLOUD_OFFICIAL_MCP: "0",
    ...envOverrides,
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

describe("MCP tools end-to-end", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("registers all expected local tools", async () => {
    const conn = await connectTestClient();
    try {
      const { tools } = await conn.client.listTools();
      expect(tools.length).toBe(133);
      const names = new Set(tools.map((t) => t.name));
      expect(names.has("list_domains")).toBe(true);
      expect(names.has("get_caas_pod_logs")).toBe(true);
      expect(names.has("invoke_cdn_api")).toBe(true);
      expect(names.has("invoke_iaas_v3_api")).toBe(true);
    } finally {
      await conn.close();
    }
  });

  it("list_domains returns API payload through MCP protocol", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ data: [{ domain: "example.com" }] }), { status: 200 }),
    );
    const conn = await connectTestClient();
    try {
      const res = await conn.client.callTool({ name: "list_domains", arguments: {} });
      expect(res.isError).toBeFalsy();
      const text = (res.content[0] as { text: string }).text;
      expect(JSON.parse(text)).toEqual({ data: [{ domain: "example.com" }] });
    } finally {
      await conn.close();
    }
  });

  it("get_caas_pod_logs handles plain-text Kubernetes logs", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response("2026-01-01 INFO server started\n", {
        status: 200,
        headers: { "content-type": "text/plain" },
      }),
    );
    const conn = await connectTestClient();
    try {
      const res = await conn.client.callTool({
        name: "get_caas_pod_logs",
        arguments: { zone: "ir-tbz-sh1", namespace: "prod", name: "web-0" },
      });
      expect(res.isError).toBeFalsy();
      const text = (res.content[0] as { text: string }).text;
      expect(JSON.parse(text)).toEqual({
        zone: "ir-tbz-sh1",
        namespace: "prod",
        pod: "web-0",
        logs: "2026-01-01 INFO server started\n",
      });
    } finally {
      await conn.close();
    }
  });

  it("rejects traversal paths in invoke_cdn_api", async () => {
    const conn = await connectTestClient();
    try {
      const res = await conn.client.callTool({
        name: "invoke_cdn_api",
        arguments: { method: "DELETE", path: "/domains/.." },
      });
      expect(res.isError).toBe(true);
      expect(globalThis.fetch).not.toHaveBeenCalled();
    } finally {
      await conn.close();
    }
  });

  it("rejects invalid region in invoke_iaas_v3_api", async () => {
    const conn = await connectTestClient();
    try {
      const res = await conn.client.callTool({
        name: "invoke_iaas_v3_api",
        arguments: { method: "GET", region: "evil.com#", path: "/servers" },
      });
      expect(res.isError).toBe(true);
      expect(globalThis.fetch).not.toHaveBeenCalled();
    } finally {
      await conn.close();
    }
  });

  it("blocks mutating tool calls in ARVANCLOUD_READ_ONLY=1 mode", async () => {
    const conn = await connectTestClient({ ARVANCLOUD_READ_ONLY: "1" });
    try {
      const res = await conn.client.callTool({
        name: "purge_cache",
        arguments: { domain: "example.com", purge: "all" },
      });
      expect(res.isError).toBe(true);
      const text = (res.content[0] as { text: string }).text;
      expect(JSON.parse(text).error).toBe("read_only");
      expect(globalThis.fetch).not.toHaveBeenCalled();
    } finally {
      await conn.close();
    }
  });
});

describe("destructive tool validation", () => {
  it("delete requires record_id", async () => {
    const { RecordIdSchema } = await import("../src/schemas/common.js");
    expect(() => RecordIdSchema.parse("")).toThrow();
  });

  it("purge individual without urls fails", async () => {
    const { PurgeCacheSchema } = await import("../src/schemas/common.js");
    const r = PurgeCacheSchema.safeParse({ domain: "a.com", purge: "individual", purge_urls: [] });
    expect(r.success).toBe(false);
  });
});
