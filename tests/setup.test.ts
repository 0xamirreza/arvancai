import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { mergeMcpServersFile, mergeOpenCodeFile, resolveApiKey } from "../src/cli/setup.js";

const temps: string[] = [];

afterEach(() => {
  for (const t of temps.splice(0)) {
    rmSync(t, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const d = mkdtempSync(path.join(os.tmpdir(), "arvancai-setup-"));
  temps.push(d);
  return d;
}

describe("resolveApiKey", () => {
  it("prefers env", () => {
    const prev = process.env.ARVANCLOUD_API_KEY;
    process.env.ARVANCLOUD_API_KEY = "from-env";
    expect(resolveApiKey("old")).toBe("from-env");
    if (prev === undefined) delete process.env.ARVANCLOUD_API_KEY;
    else process.env.ARVANCLOUD_API_KEY = prev;
  });
});

describe("mergeMcpServersFile", () => {
  it("creates mcpServers and preserves siblings", () => {
    const dir = tempDir();
    const file = path.join(dir, "mcp.json");
    writeFileSync(
      file,
      JSON.stringify({ mcpServers: { other: { command: "x" } } }, null, 2),
    );
    const r = mergeMcpServersFile(file, "key-1");
    expect(r.action).toBe("created");
    const doc = JSON.parse(readFileSync(file, "utf8")) as {
      mcpServers: { other: unknown; arvancai: { env: { ARVANCLOUD_API_KEY: string }; args: string[] } };
    };
    expect(doc.mcpServers.other).toEqual({ command: "x" });
    expect(doc.mcpServers.arvancai.env.ARVANCLOUD_API_KEY).toBe("key-1");
    expect(doc.mcpServers.arvancai.args[0]).toMatch(/arvancai\.js$/);
  });

  it("keeps existing key when placeholder passed", () => {
    const dir = tempDir();
    const file = path.join(dir, "mcp.json");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({
        mcpServers: {
          arvancai: { command: "old", env: { ARVANCLOUD_API_KEY: "keep-me" } },
        },
      }),
    );
    const prev = process.env.ARVANCLOUD_API_KEY;
    delete process.env.ARVANCLOUD_API_KEY;
    const r = mergeMcpServersFile(file, "<MU-KEY>");
    expect(r.action).toBe("updated");
    const doc = JSON.parse(readFileSync(file, "utf8")) as {
      mcpServers: { arvancai: { env: { ARVANCLOUD_API_KEY: string } } };
    };
    expect(doc.mcpServers.arvancai.env.ARVANCLOUD_API_KEY).toBe("keep-me");
    if (prev === undefined) delete process.env.ARVANCLOUD_API_KEY;
    else process.env.ARVANCLOUD_API_KEY = prev;
  });
});

describe("mergeOpenCodeFile", () => {
  it("writes OpenCode local MCP shape", () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    const r = mergeOpenCodeFile(file, "k2");
    expect(["created", "updated"]).toContain(r.action);
    expect(existsSync(file)).toBe(true);
    const doc = JSON.parse(readFileSync(file, "utf8")) as {
      $schema?: string;
      mcp: {
        arvancai: {
          type: string;
          enabled: boolean;
          command: string[];
          environment: { ARVANCLOUD_API_KEY: string };
        };
      };
    };
    expect(doc.$schema).toBe("https://opencode.ai/config.json");
    expect(doc.mcp.arvancai.type).toBe("local");
    expect(doc.mcp.arvancai.enabled).toBe(true);
    expect(Array.isArray(doc.mcp.arvancai.command)).toBe(true);
    expect(doc.mcp.arvancai.command.length).toBeGreaterThanOrEqual(2);
    expect(doc.mcp.arvancai.environment.ARVANCLOUD_API_KEY).toBe("k2");
  });

  it("migrates legacy Cursor-shaped OpenCode entry", () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    writeFileSync(
      file,
      JSON.stringify({
        mcp: {
          arvancai: {
            command: "old-node",
            args: ["old-bin"],
            env: { ARVANCLOUD_API_KEY: "keep-me" },
          },
        },
      }),
    );
    const prev = process.env.ARVANCLOUD_API_KEY;
    delete process.env.ARVANCLOUD_API_KEY;
    mergeOpenCodeFile(file, "<MU-KEY>");
    const doc = JSON.parse(readFileSync(file, "utf8")) as {
      mcp: { arvancai: { type: string; environment: { ARVANCLOUD_API_KEY: string } } };
    };
    expect(doc.mcp.arvancai.type).toBe("local");
    expect(doc.mcp.arvancai.environment.ARVANCLOUD_API_KEY).toBe("keep-me");
    if (prev === undefined) delete process.env.ARVANCLOUD_API_KEY;
    else process.env.ARVANCLOUD_API_KEY = prev;
  });

  it("refuses to overwrite invalid JSON config files", () => {
    const dir = tempDir();
    const file = path.join(dir, "mcp.json");
    const invalid = "{ /* comment */ \"mcpServers\": { \"keep\": {}, } }";
    writeFileSync(file, invalid, "utf8");
    const r = mergeMcpServersFile(file, "k1");
    expect(r.action).toBe("failed");
    expect(r.detail).toMatch(/not valid JSON/i);
    expect(readFileSync(file, "utf8")).toBe(invalid);
  });

  it("refuses to overwrite non-object JSON root", () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    writeFileSync(file, "[]", "utf8");
    const r = mergeOpenCodeFile(file, "k1");
    expect(r.action).toBe("failed");
    expect(r.detail).toMatch(/not a JSON object/i);
    expect(readFileSync(file, "utf8")).toBe("[]");
  });

  it("writes config files with 0600 permissions", () => {
    const dir = tempDir();
    const file = path.join(dir, "mcp.json");
    const r = mergeMcpServersFile(file, "secret-key");
    expect(r.action).toBe("created");
    if (process.platform !== "win32") {
      expect(statSync(file).mode & 0o777).toBe(0o600);
    }
  });
});
