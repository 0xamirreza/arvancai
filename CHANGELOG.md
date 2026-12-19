# Changelog

## 0.7.0

### Tool Definition Quality (TDQS)
- Metadata-only refactor across all 133 MCP tools to improve Purpose, Behavior, Completeness, Parameters, Conciseness, and Usage Guidelines (no tool/parameter names, types, HTTP methods, paths, or runtime logic changed)
- Removed internal maintainer notes (`Offline FA`, `FA SDK`, `EN/FA`, `CDN Go SDK`, `Official API Usage`, `ar-prometheus-exporter`) and redundant `[READ]`/`[WRITE]`/`[DESTRUCTIVE]`/`[OPENAPI]` prefixes in favor of MCP annotations
- Achieved 100% parameter description coverage across all top-level and nested schema properties, with standardized descriptions for `domain`, `region`, `zone`, `namespace`, `bucket`, and `*_id` fields
- Added workflow links between `list_*` and `get_*`/`update_*`/`delete_*` tools, operational consequences for write/destructive calls, and sibling disambiguation (S3 vs Storage management API, IaaS v1 vs v3, VOD/LIVE/VADS domains)

### Security
- Enforce strict alphanumeric slug validation (`region` / `zone`) in schemas and HTTP client (`eccV3Request`, `caasRequest`) to prevent SSRF / header leaks
- Reject dot-segments (`.` / `..`), encoded separators (`%2e`, `%2f`), backslashes, query/hash characters, and null bytes in OpenAPI allowlist path matching (`isSafeConcretePath`)
- Harden `arvancai setup`: refuse to overwrite invalid/non-object JSON config files, write atomically, and enforce `0o600` permissions on config files containing API keys
- Redact sensitive keys recursively (including `arvancloud-api-key`, `api_key`, `apikey`, `secret`, `token`, `password`, and `authorization`) in errors and logs with circular-reference guards
- Expand `isLikelyWriteToolName` read-only heuristic with mutating verbs (`run`, `execute`, `apply`, `start`, `stop`, `restart`, `reboot`, `power`, `trigger`, `reprioritize`, `attach`, `detach`, etc.) using word-boundary matching

### Fixes
- Request plain text (`accept: "text"`) in `get_caas_pod_logs` so Kubernetes logs are not rejected as malformed JSON
- Clamp and cap `Retry-After` waits to `[0, 30_000]` ms in `ArvanCloudClient`
- Clear connect timeout timer, close late connections after timeout, and register `SIGINT`/`SIGTERM` cleanup for bridged official MCP clients
- Enforce `max_bytes` while streaming in `get_object_text` (destroying oversized streams) and reuse cached `S3Client` instances
- Add request timeout (`AbortSignal.timeout`) to `arvancloud://cdn/edge-ips` resource fetch
- Fix copy-paste description typo on `list_ai_datasets`

### Tooling & Tests
- Add end-to-end MCP protocol tests (`InMemoryTransport` + `Client`), security regression tests, and streaming cap tests (50 passing tests across 6 suites)
- Add MIT `LICENSE` file matching `package.json`
- Add GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `typecheck`, `build`, and `test` on Node 20 and 22

## 0.6.2

### Fixes
- OpenCode setup writes the required local MCP shape (`type: "local"`, `command` array, `enabled`, `environment`) instead of the Cursor-style `command`/`args`/`env` object that made OpenCode reject config

## 0.6.1

### Features
- Canonical auth: `Authorization: Apikey <uuid>` (normalize bare / Apikey / Bearer env values)
- `ARVANCLOUD_READ_ONLY=1` — block mutating HTTP, S3 writes, and non-read bridged tools
- Named tools: `import_dns_zone`, `export_dns_zone`, `get_region_quota`
- Skill: TLS/acme.sh DNS-01, Iran DNS gotchas, wallet note (`skill/references/dns.md`, `gotchas.md`)

### Docs
- README / ARCHITECTURE / SECURITY / DEVELOPMENT refreshed for bridge + auth + read-only
- `docs/bridge-official-mcp.md` — hosted MCP bridge behaviour
- Traceability, authentication, api-inventory, unknowns, examples README updated

## 0.6.0

- Official hosted MCP bridge to `https://mcp.arvancloud.ir` (Cloud Logs management + future toolsets)
- Soft-fail when remote unreachable; `ARVANCLOUD_OFFICIAL_MCP*` env knobs

## 0.5.x

- Initial npm package: local OpenAPI-backed tools, auto `setup`, Agent Skill
