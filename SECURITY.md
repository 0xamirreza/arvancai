# Security

## Credentials

- Use Machine User keys with least privilege IAM policies.
- Configure via `ARVANCLOUD_API_KEY` only (or process env from the MCP host).
- Never commit `.env` or keys.
- `arvancai setup` writes MCP config files atomically with `0600` permissions and refuses to overwrite invalid/non-object JSON configs so existing settings are preserved.
- Logs and `ArvanCloudError` details recursively redact authorization/secret-like fields (including `authorization`, `arvancloud-api-key`, `api_key`, `apikey`, `secret`, `token`, `password`) with circular-reference guards; never print the API key.
- Object Storage S3 uses separate HMAC env vars (`ARVANCLOUD_S3_*`), never the Machine User key for SigV4.

## Auth on the wire

| Target | Header |
| ------ | ------ |
| Local napi / OpenAPI HTTP | `Authorization: Apikey <uuid>` (normalized from env) |
| Hosted MCP bridge | `Arvancloud-Api-Key: apikey <uuid>` |

Do not log either header.

## MCP boundaries

- No shell execution tools.
- No arbitrary URL fetch / SSRF-style tools; `region` and `zone` slugs are validated strictly in both Zod schemas and `ArvanCloudClient` before building regional URLs.
- No unrestricted ArvanCloud HTTP proxy (`raw_api`).
- OpenAPI invokers only allow paths in mirrored allowlists and reject traversal segments (`.`, `..`, `%2e`, `%2f`, `\`, `?`, `#`, null bytes).
- `get_object_text` enforces `max_bytes` both via `HeadObject` and during streaming.
- Destructive tools are explicitly named and validated.
- Hosted MCP tools are re-exported through the bridge; treat them with the same caution as panel/API writes (confirm before delete Space/Sink/Forwarder).

## Read-only mode

Set `ARVANCLOUD_READ_ONLY=1` for audit agents:

- Blocks POST / PUT / PATCH / DELETE on the HTTP client
- Blocks S3 create/put/delete bucket & object
- Refuses non-read bridged official MCP tools

Prefer a Machine User with read-scoped IAM **and** `ARVANCLOUD_READ_ONLY=1` when possible.

## Operational risk

| Action | Risk |
| ------ | ---- |
| `delete_dns_record` | Removes DNS resolution for that record |
| `import_dns_zone` | May create many records at once |
| `purge_cache` (`all`) | Origin load spike / brief stale-content miss storms |
| `update_ssl_settings` (HSTS) | Hard to reverse until max-age expires (official docs warn) |
| Bridged Logs delete Space/Sink/Forwarder | May be irreversible — confirm first |

## Reporting

Treat this as infrastructure automation. Prefer read-only machine users for audit agents.
