import { Readable } from "node:stream";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { McpServer, InMemoryTransport } from "@modelcontextprotocol/server";
import { Client } from "@modelcontextprotocol/client";
import { loadConfig } from "../src/client/auth.js";

const sendMock = vi.fn();

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-s3")>();
  return {
    ...actual,
    S3Client: vi.fn(() => ({ send: sendMock })),
  };
});

import { registerObjectStorageTools } from "../src/tools/object-storage.js";

describe("object storage get_object_text streaming cap", () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it("aborts streaming when body exceeds max_bytes despite smaller HEAD ContentLength", async () => {
    const server = new McpServer({ name: "s3-test", version: "0.0.0" });
    const config = loadConfig({
      ARVANCLOUD_API_KEY: "test",
      ARVANCLOUD_S3_ACCESS_KEY_ID: "ak",
      ARVANCLOUD_S3_SECRET_ACCESS_KEY: "sk",
    });
    registerObjectStorageTools(server, {
      config,
      apiRequest: async () => ({}),
    });

    const bigStream = Readable.from([Buffer.alloc(64, "a"), Buffer.alloc(64, "b")]);
    const destroySpy = vi.spyOn(bigStream, "destroy");

    sendMock
      .mockResolvedValueOnce({ ContentLength: 10 })
      .mockResolvedValueOnce({ ContentType: "text/plain", Body: bigStream });

    const [ct, st] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0.0.0" });
    await Promise.all([server.connect(st), client.connect(ct)]);

    try {
      const res = await client.callTool({
        name: "get_object_text",
        arguments: { bucket: "b", key: "k", max_bytes: 50 },
      });
      expect(res.isError).toBe(true);
      const payload = JSON.parse((res.content[0] as { text: string }).text);
      expect(payload.error).toBe("validation");
      expect(payload.message).toMatch(/exceeded max_bytes=50/);
      expect(destroySpy).toHaveBeenCalled();
    } finally {
      await client.close();
      await server.close();
    }
  });
});
