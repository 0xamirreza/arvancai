import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { binEntryPath, skillSourceDir } from "./package-root.js";

export type SetupResult = {
  host: string;
  path: string;
  action: "created" | "updated" | "copied" | "skipped" | "failed";
  detail?: string;
};

const PLACEHOLDER = "<MU-KEY>";

export function resolveApiKey(existing?: string): string {
  const fromEnv = process.env.ARVANCLOUD_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  if (existing && existing !== PLACEHOLDER && existing.length > 0) return existing;
  return PLACEHOLDER;
}

export function mcpServerEntry(apiKey: string): Record<string, unknown> {
  // Absolute node + bin path so GUI apps without nvm PATH still work.
  const env: Record<string, string> = {
    ARVANCLOUD_API_KEY: apiKey,
  };
  // Preserve optional bridge overrides from the current shell when wiring clients.
  for (const key of [
    "ARVANCLOUD_OFFICIAL_MCP",
    "ARVANCLOUD_OFFICIAL_MCP_URL",
    "ARVANCLOUD_OFFICIAL_MCP_TOOLSETS",
    "ARVANCLOUD_OFFICIAL_MCP_TIMEOUT_MS",
    "ARVANCLOUD_READ_ONLY",
    "ARVANCLOUD_S3_ACCESS_KEY_ID",
    "ARVANCLOUD_S3_SECRET_ACCESS_KEY",
  ] as const) {
    const v = process.env[key]?.trim();
    if (v) env[key] = v;
  }
  return {
    command: process.execPath,
    args: [binEntryPath()],
    env,
  };
}

function readJsonStrict(file: string): Record<string, unknown> {
  if (!existsSync(file)) return {};
  const raw = readFileSync(file, "utf8");
  if (!raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Existing config is not valid JSON (${detail}). Refusing to overwrite to protect your other MCP servers.`,
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(
      "Existing config root is not a JSON object. Refusing to overwrite to protect your config.",
    );
  }
  return parsed as Record<string, unknown>;
}

function writeJsonSecure(file: string, data: unknown): void {
  const dir = path.dirname(file);
  mkdirSync(dir, { recursive: true });
  const content = `${JSON.stringify(data, null, 2)}\n`;
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  try {
    writeFileSync(tmp, content, { encoding: "utf8", mode: 0o600 });
    renameSync(tmp, file);
    chmodSync(file, 0o600);
  } catch (err) {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      /* ignore cleanup error */
    }
    throw err;
  }
}

/** Merge arvancai into a classic `{ mcpServers: { ... } }` file. */
export function mergeMcpServersFile(file: string, apiKey: string): SetupResult {
  const host = path.basename(path.dirname(file)) + "/" + path.basename(file);
  try {
    const doc = readJsonStrict(file);
    const servers =
      doc.mcpServers && typeof doc.mcpServers === "object" && !Array.isArray(doc.mcpServers)
        ? ({ ...(doc.mcpServers as Record<string, unknown>) } as Record<string, unknown>)
        : {};
    const prev = servers.arvancai as { env?: { ARVANCLOUD_API_KEY?: string } } | undefined;
    const key = apiKey !== PLACEHOLDER ? apiKey : resolveApiKey(prev?.env?.ARVANCLOUD_API_KEY);
    const existed = Boolean(servers.arvancai);
    servers.arvancai = mcpServerEntry(key);
    doc.mcpServers = servers;
    writeJsonSecure(file, doc);
    return { host, path: file, action: existed ? "updated" : "created" };
  } catch (err) {
    return {
      host,
      path: file,
      action: "failed",
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * OpenCode MCP local servers:
 *   { type: "local", command: [node, bin], enabled: true, environment: {...} }
 * Docs: https://opencode.ai/docs/mcp-servers/
 */
export function openCodeMcpEntry(apiKey: string): Record<string, unknown> {
  const classic = mcpServerEntry(apiKey);
  const env = (classic.env as Record<string, string>) ?? {};
  return {
    type: "local",
    command: [classic.command as string, ...((classic.args as string[]) ?? [])],
    enabled: true,
    environment: env,
  };
}

/** OpenCode uses `{ mcp: { name: { type, command[], enabled, environment } } }`. */
export function mergeOpenCodeFile(file: string, apiKey: string): SetupResult {
  const host = "opencode/" + path.basename(file);
  try {
    const doc = readJsonStrict(file);
    if (!doc.$schema) doc.$schema = "https://opencode.ai/config.json";
    const mcp =
      doc.mcp && typeof doc.mcp === "object" && !Array.isArray(doc.mcp)
        ? ({ ...(doc.mcp as Record<string, unknown>) } as Record<string, unknown>)
        : {};
    const prev = mcp.arvancai as
      | {
          env?: { ARVANCLOUD_API_KEY?: string };
          environment?: { ARVANCLOUD_API_KEY?: string };
        }
      | undefined;
    const prevKey = prev?.environment?.ARVANCLOUD_API_KEY ?? prev?.env?.ARVANCLOUD_API_KEY;
    const key = apiKey !== PLACEHOLDER ? apiKey : resolveApiKey(prevKey);
    const existed = Boolean(mcp.arvancai);
    mcp.arvancai = openCodeMcpEntry(key);
    doc.mcp = mcp;
    writeJsonSecure(file, doc);
    return { host, path: file, action: existed ? "updated" : "created" };
  } catch (err) {
    return {
      host,
      path: file,
      action: "failed",
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export function copySkill(destDir: string): SetupResult {
  try {
    const src = skillSourceDir();
    mkdirSync(path.dirname(destDir), { recursive: true });
    cpSync(src, destDir, { recursive: true });
    // Ensure SKILL.md is present (cpSync is enough; touch for clarity)
    if (!existsSync(path.join(destDir, "SKILL.md"))) {
      copyFileSync(path.join(src, "SKILL.md"), path.join(destDir, "SKILL.md"));
    }
    return { host: "cursor-skill", path: destDir, action: "copied" };
  } catch (err) {
    return {
      host: "cursor-skill",
      path: destDir,
      action: "failed",
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

function home(...parts: string[]): string {
  return path.join(os.homedir(), ...parts);
}

export function discoverTargets(): Array<{
  kind: "mcpServers" | "opencode" | "skill";
  file: string;
}> {
  const targets: Array<{ kind: "mcpServers" | "opencode" | "skill"; file: string }> = [
    { kind: "mcpServers", file: home(".cursor", "mcp.json") },
    { kind: "skill", file: home(".cursor", "skills", "arvancai") },
    { kind: "mcpServers", file: home(".codeium", "windsurf", "mcp_config.json") },
    { kind: "mcpServers", file: home(".config", "Claude", "claude_desktop_config.json") },
    { kind: "mcpServers", file: home("Library", "Application Support", "Claude", "claude_desktop_config.json") },
    { kind: "mcpServers", file: home(".codex", "mcp.json") },
    { kind: "opencode", file: home(".config", "opencode", "opencode.json") },
  ];
  return targets;
}

export type RunSetupOptions = {
  apiKey?: string;
  /** Only write MCP configs whose parent dir already exists (except Cursor). */
  preferExistingHosts?: boolean;
};

export function runSetup(opts: RunSetupOptions = {}): SetupResult[] {
  const apiKey = resolveApiKey(opts.apiKey);
  const results: SetupResult[] = [];
  const prefer = opts.preferExistingHosts ?? false;

  for (const t of discoverTargets()) {
    if (t.kind === "skill") {
      results.push(copySkill(t.file));
      continue;
    }

    const parent = path.dirname(t.file);
    const isCursor = t.file.includes(`${path.sep}.cursor${path.sep}`);
    if (prefer && !isCursor && !existsSync(parent) && !existsSync(t.file)) {
      results.push({
        host: path.basename(parent),
        path: t.file,
        action: "skipped",
        detail: "host config directory not found",
      });
      continue;
    }

    if (t.kind === "opencode") {
      if (prefer && !existsSync(parent) && !existsSync(t.file)) {
        results.push({
          host: "opencode",
          path: t.file,
          action: "skipped",
          detail: "host config directory not found",
        });
        continue;
      }
      results.push(mergeOpenCodeFile(t.file, apiKey));
      continue;
    }

    results.push(mergeMcpServersFile(t.file, apiKey));
  }

  return results;
}
