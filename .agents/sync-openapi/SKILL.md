---
name: sync-openapi
description: Sync the backend OpenAPI spec into this frontend repo. Use when implementing or updating API calls, when the backend contract changed, or when the user asks to sync openapi.yaml.
---

# Sync OpenAPI spec

Canonical spec: `hevelius-backend/api/openapi.yaml`. Frontend copy is gitignored at `api/openapi.yaml`.

## Steps

1. Ensure the backend repo is available (default sibling path `../hevelius-backend`, or set `HEVELIUS_BACKEND_PATH`).
2. Sync:
   - Working tree: `npm run sync-openapi`
   - Specific backend branch: `npm run sync-openapi -- <branch>`
3. Prefer the synced spec over existing Angular models/services; update types and calls to match.
4. Do not commit `api/openapi.yaml`.

## Notes

- Backend first when the contract is changing; then sync and update the frontend.
- Auth: operations with `security: [bearerAuth]` need `Authorization: Bearer <token>`.

## See also

- [AGENTS.md](../../AGENTS.md) §5
- [.cursor/rules/api-openapi-contract.mdc](../../.cursor/rules/api-openapi-contract.mdc)
- [scripts/sync-openapi.js](../../scripts/sync-openapi.js)
