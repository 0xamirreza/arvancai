import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type AllowedOp = { method: string; path: string };

export type Allowlist = {
  product: string;
  source: string;
  title?: string;
  version?: string;
  operations: AllowedOp[];
};

const __dirname = dirname(fileURLToPath(import.meta.url));

export function loadAllowlist(product: string): Allowlist {
  const raw = readFileSync(join(__dirname, "allowlists", `${product}.json`), "utf8");
  return JSON.parse(raw) as Allowlist;
}

/** Normalize OpenAPI / request paths for comparison. */
export function normalizePath(path: string): string {
  let p = path.trim();
  if (!p.startsWith("/")) p = `/${p}`;
  // collapse duplicate slashes
  p = p.replace(/\/{2,}/g, "/");
  // strip trailing slash except root
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p;
}

function isParamSegment(seg: string): boolean {
  return (seg.startsWith("{") && seg.endsWith("}")) || seg.startsWith(":");
}

/** True when concrete path contains no dot-segment, backslash, or encoded separator traversal. */
export function isSafeConcretePath(concrete: string): boolean {
  if (concrete.includes("\\") || concrete.includes("\0")) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(concrete);
  } catch {
    return false;
  }
  if (decoded.includes("\\") || decoded.includes("\0")) return false;
  if (decoded.includes("?") || decoded.includes("#")) return false;
  // Reject encoded slash (%2f) changing segment boundaries.
  if (/%2f/i.test(concrete)) return false;

  for (const raw of concrete.split("/")) {
    if (raw === "." || raw === "..") return false;
  }
  for (const seg of decoded.split("/")) {
    if (seg === "." || seg === "..") return false;
  }
  return true;
}

/** True when concrete path matches an OpenAPI path template (supports `{id}` and `:id`). */
export function pathMatchesTemplate(template: string, concrete: string): boolean {
  const normalized = normalizePath(concrete);
  if (!isSafeConcretePath(normalized)) return false;
  const tParts = normalizePath(template).split("/").filter(Boolean);
  const cParts = normalized.split("/").filter(Boolean);
  if (tParts.length !== cParts.length) return false;
  for (let i = 0; i < tParts.length; i++) {
    if (isParamSegment(tParts[i]!)) continue;
    if (tParts[i] !== cParts[i]) return false;
  }
  return true;
}

export function findAllowedOp(
  allowlist: Allowlist,
  method: string,
  concretePath: string,
): AllowedOp | undefined {
  const m = method.toUpperCase();
  const path = normalizePath(concretePath);
  if (!isSafeConcretePath(path)) return undefined;
  return allowlist.operations.find(
    (op) => op.method === m && pathMatchesTemplate(op.path, path),
  );
}
