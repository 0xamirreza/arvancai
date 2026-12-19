import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ArvanCloudClient } from "../src/client/arvancloud-client.js";
import { loadConfig, authHeaders } from "../src/client/auth.js";
import { ArvanCloudError } from "../src/client/errors.js";
import { PurgeCacheSchema, CreateDnsRecordSchema, DomainNameSchema } from "../src/schemas/common.js";

describe("auth", () => {
  it("requires API key", () => {
    expect(() => loadConfig({})).toThrow(/ARVANCLOUD_API_KEY/);
  });

  it("loads defaults", () => {
    const cfg = loadConfig({ ARVANCLOUD_API_KEY: "test-key" });
    expect(cfg.cdnBaseUrl).toBe("https://napi.arvancloud.ir/cdn/4.0");
    expect(cfg.eccBaseUrl).toBe("https://napi.arvancloud.ir/ecc/v1");
    expect(cfg.vodBaseUrl).toBe("https://napi.arvancloud.ir/vod/2.0");
    expect(cfg.edgeBaseUrl).toBe("https://napi.arvancloud.ir/edge-computing/v1");
    expect(cfg.liveBaseUrl).toBe("https://napi.arvancloud.ir/live/2.0");
    expect(cfg.vadsBaseUrl).toBe("https://napi.arvancloud.ir/vads/2.0");
    expect(cfg.aiaasBaseUrl).toBe("https://napi.arvancloud.ir/ai/v1");
    expect(cfg.caasZonesBaseUrl).toBe("https://napi.arvancloud.ir/caas/v2/zones");
    expect(cfg.eccV3BaseUrlTemplate).toBe("https://ecc.{region}.arvanapis.ir/v3");
    expect(cfg.storageApiBaseUrl).toBe("https://storage.arvanapis.ir/v1");
    expect(cfg.loggingBaseUrl).toBe("https://napi.arvancloud.ir/logging/v1");
    expect(cfg.s3Endpoint).toBe("https://s3.ir-thr-at1.arvanstorage.ir");
    expect(cfg.readOnly).toBe(false);
    expect(authHeaders("test-key").Authorization).toBe("Apikey test-key");
  });

  it("normalizes Apikey / bare UUID for Authorization", () => {
    expect(authHeaders("Apikey already").Authorization).toBe("Apikey already");
    expect(authHeaders("apikey lower").Authorization).toBe("Apikey lower");
    expect(authHeaders("Bearer tok").Authorization).toBe("Apikey tok");
  });

  it("formats CloudLogs Authorization with Apikey prefix", async () => {
    const { loggingAuthHeaders } = await import("../src/client/auth.js");
    expect(loggingAuthHeaders("raw-key").Authorization).toBe("Apikey raw-key");
    expect(loggingAuthHeaders("Apikey already").Authorization).toBe("Apikey already");
  });

  it("enables readOnly from env", () => {
    expect(loadConfig({ ARVANCLOUD_API_KEY: "k", ARVANCLOUD_READ_ONLY: "1" }).readOnly).toBe(true);
  });
});

describe("schemas", () => {
  it("accepts valid domain", () => {
    expect(DomainNameSchema.parse("example.com")).toBe("example.com");
  });

  it("rejects invalid domain", () => {
    expect(() => DomainNameSchema.parse("http://example.com")).toThrow();
  });

  it("requires purge_urls for individual purge", () => {
    const r = PurgeCacheSchema.safeParse({
      domain: "example.com",
      purge: "individual",
    });
    expect(r.success).toBe(false);
  });

  it("rejects purge_urls with purge=all", () => {
    const r = PurgeCacheSchema.safeParse({
      domain: "example.com",
      purge: "all",
      purge_urls: ["https://example.com/a"],
    });
    expect(r.success).toBe(false);
  });

  it("accepts create dns record shape", () => {
    const r = CreateDnsRecordSchema.parse({
      domain: "example.com",
      type: "A",
      name: "www",
      value: [{ ip: "1.2.3.4", country: "" }],
      ttl: 120,
      cloud: false,
    });
    expect(r.type).toBe("A");
  });
});

describe("ArvanCloudClient", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function client() {
    return new ArvanCloudClient(
      loadConfig({ ARVANCLOUD_API_KEY: "secret-key-do-not-leak" }),
    );
  }

  it("sends normalized Apikey Authorization header", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await client().cdnRequest("domains", { method: "GET", idempotent: true });
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers.Authorization).toBe("Apikey secret-key-do-not-leak");
    expect(init.headers.Accept).toBe("application/json");
  });

  it("blocks mutating requests in read-only mode", async () => {
    const c = new ArvanCloudClient(
      loadConfig({ ARVANCLOUD_API_KEY: "k", ARVANCLOUD_READ_ONLY: "true" }),
    );
    await expect(c.cdnRequest("domains/x/caching/purge", { method: "POST", body: { purge: "all" } })).rejects.toMatchObject({
      className: "read_only",
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("maps 401 to authentication error", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ message: "Unauthenticated." }), { status: 401 }),
    );

    await expect(client().cdnRequest("domains", { method: "GET" })).rejects.toMatchObject({
      className: "authentication",
      message: "Unauthenticated.",
    });
  });

  it("maps 404 to not_found", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ message: "Not found" }), { status: 404 }),
    );

    await expect(
      client().cdnRequest("domains/missing.example", { method: "GET" }),
    ).rejects.toBeInstanceOf(ArvanCloudError);
  });

  it("does not retry non-idempotent POST on 500", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ message: "fail" }), { status: 500 }),
    );

    await expect(
      client().cdnRequest("domains/dns-service", {
        method: "POST",
        body: { domain: "x.com", domain_type: "full" },
      }),
    ).rejects.toMatchObject({ className: "server" });

    expect((globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1);
  });

  it("retries GET on 429 then succeeds", async () => {
    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "slow down" }), {
          status: 429,
          headers: { "retry-after": "0" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [] }), { status: 200 }),
      );

    const data = await client().cdnRequest("domains", { method: "GET", idempotent: true });
    expect(data).toEqual({ data: [] });
    expect(fetchMock.mock.calls.length).toBe(2);
  });

  it("builds CDN URLs correctly", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response("{}", { status: 200 }),
    );
    await client().cdnRequest("domains/example.com/dns-records", { method: "GET" });
    const [url] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://napi.arvancloud.ir/cdn/4.0/domains/example.com/dns-records");
  });

  it("rejects SSRF-style region and zone values before fetching", async () => {
    await expect(
      client().eccV3Request("evil.com#", "servers", { method: "GET" }),
    ).rejects.toMatchObject({ className: "validation" });
    await expect(
      client().eccV3Request("ir-thr-c2/evil", "servers", { method: "GET" }),
    ).rejects.toMatchObject({ className: "validation" });
    await expect(
      client().caasRequest("evil/../other", "api/v1/namespaces/ns/pods", { method: "GET" }),
    ).rejects.toMatchObject({ className: "validation" });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("caps Retry-After wait to avoid indefinite hangs", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
      fetchMock
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ message: "slow" }), {
            status: 429,
            headers: { "retry-after": "3600" },
          }),
        )
        .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

      const promise = client().cdnRequest("domains", { method: "GET", idempotent: true });
      await vi.advanceTimersByTimeAsync(30_000);
      const data = await promise;
      expect(data).toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("error redaction and write heuristic", () => {
  it("redacts nested sensitive fields and handles circular references", () => {
    const details: Record<string, unknown> = {
      ok: false,
      headers: {
        Authorization: "Apikey secret",
        "Arvancloud-Api-Key": "apikey secret",
      },
      nested: [{ api_key: "k", token: "t", safe: "visible" }],
    };
    details.self = details;
    const err = new ArvanCloudError("server", "boom", { details });
    const json = err.toJSON().details as Record<string, unknown>;
    expect(json.headers).toEqual({
      Authorization: "[redacted]",
      "Arvancloud-Api-Key": "[redacted]",
    });
    expect(json.nested).toEqual([{ api_key: "[redacted]", token: "[redacted]", safe: "visible" }]);
    expect(json.self).toBe("[circular]");
  });

  it("flags mutating tool verbs accurately", async () => {
    const { isLikelyWriteToolName } = await import("../src/tools/helpers.js");
    expect(isLikelyWriteToolName("run_command")).toBe(true);
    expect(isLikelyWriteToolName("logs_space_delete")).toBe(true);
    expect(isLikelyWriteToolName("server_reboot")).toBe(true);
    expect(isLikelyWriteToolName("reprioritize_rules")).toBe(true);
    expect(isLikelyWriteToolName("attach_volume")).toBe(true);
    expect(isLikelyWriteToolName("logs_space_list")).toBe(false);
    expect(isLikelyWriteToolName("address_list")).toBe(false);
    expect(isLikelyWriteToolName("get_domain")).toBe(false);
  });
});
