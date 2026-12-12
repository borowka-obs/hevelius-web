---
name: add-api-feature
description: Add or change an API-backed feature across Flask backend and Angular frontend. Use when adding endpoints, new pages that call the API, or keeping FE/BE request and response shapes in sync.
---

# Add API-backed feature

One feature = one scope covering backend + frontend. Contract first, then both sides.

## Steps

1. **Contract**: Decide method, path, query/body, and response shape. Prefer updating backend `api/openapi.yaml` first when the backend repo is available.
2. **Sync spec** (frontend): follow [.agents/sync-openapi/SKILL.md](../sync-openapi/SKILL.md).
3. **Backend**: Implement the route and DTOs to match the OpenAPI schemas (same field names and types).
4. **Frontend model**: Add/update `src/app/models/*.ts` to match the response; comment the backend source (e.g. route in `hevelius-backend`).
5. **Frontend service**: Call `Hevelius.apiUrl + '/your-path'` from `src/app/services/`. Use auth headers when the operation requires bearer auth.
6. **UI**: Wire the component/page to the service.
7. **Verify**: `npm run lint`; run relevant tests (`npm test -- --no-watch --no-progress --browsers=ChromeHeadlessCI` when touching app logic).

## Rules of thumb

- Do not invent endpoints or payload shapes; use the OpenAPI spec.
- Keep FE and BE field names/types identical.
- If only one repo is in the workspace, still define the contract explicitly before coding the available side.

## See also

- [AGENTS.md](../../AGENTS.md)
- [.cursor/rules/fullstack-features.mdc](../../.cursor/rules/fullstack-features.mdc)
- [.cursor/rules/api-openapi-contract.mdc](../../.cursor/rules/api-openapi-contract.mdc)
