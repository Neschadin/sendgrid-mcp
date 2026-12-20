---
name: mcp-tool-design
description: >-
  Design MCP tools for this SendGrid server: workflow tools vs endpoint dump,
  sendgrid_ naming, pagination, outputSchema, annotations, confirmToken, and
  error messages. SDK docs are mcp-docs; skills wiring is mcp-typescript-sdk-skills.
  Do not scaffold a new server. Use when adding or changing tools, descriptions,
  schemas, or MCP_TOOLS.md.
---

# MCP Tool Design

This repo is already the SendGrid MCP server. Do not scaffold another one. For SDK APIs read `mcp-docs` and fetch the live page. For Skills over MCP use `mcp-typescript-sdk-skills`. SendGrid request/response shapes come from the `twilio-docs` MCP, not from memory.

## Scope

The product is transactional send and delivery diagnostics, not a map of the whole SendGrid API.

- Prefer workflow tools that match the runbooks in `MCP_TOOLS.md` (preflight send, triage, suppressions, templates, webhook receiver, console settings that change delivery).
- Add a thin endpoint wrapper only when agents must compose an uncovered operation.
- Marketing Campaigns contact/list CRUD stays out of scope unless the user explicitly asks.
- Reseller IP Provisioning (`/v3/partners/accounts/{accountID}/ips`) stays out of scope. Subusers are the non-reseller equivalent.

When a new endpoint is in scope, implement the HTTP wrapper in `src/client.ts` and the tool in `src/tools/*.ts`. Update `MCP_TOOLS.md`.

## Naming and registration

- Internal register names are unprefixed; `registerSendgridTool` exposes them as `sendgrid_<name>`.
- Keep existing tool names and contracts stable. Add tools; do not silently rename or reshape current ones.
- `inputSchema` is a full `z.object({...})`. Read tools expose `outputSchema` and return `structuredContent`.
- List tools use the shared paging fields and return `total_count`, `count`, `offset`, `has_more`, `next_offset`.
- Optional `response_format`: `markdown` | `json`.
- Every tool accepts `onBehalfOf`. Do not add it by hand; the registration wrapper extends the schema.
- Mutating tools accept optional `idempotencyKey`. The wrapper adds it. Keyless retries are new calls. Do not collapse two identical payloads without a key.

## Mutations and safety

- Mutating tools require `confirmToken="CONFIRM"`. The wrapper appends that requirement to the tool `description`.
- Send tools can enqueue real mail. Prefer `sendgrid_validate_send_request` / `sendgrid_send_with_preflight`. `READ_ONLY=true` blocks send and mutating tools.
- Annotations are inferred in `src/tools/tool_utils.ts` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`). Override them only when the name-based inference is wrong.

## Descriptions and errors

- Names and descriptions should make the tool's purpose obvious without reading the source.
- Errors should say what failed, why, and the next tool or parameter to try (`formatToolError`).
- Keep results focused. Paginate. Do not dump unbounded SendGrid payloads.

## Evaluation

This repo has no `evaluation.xml` runner yet. Do not run `.agents/skills/**/scripts/evaluation.py` or any Python MCP eval harness: those clients predate SDK v2.

If you add evals later, score them with a Bun stdio driver against this server, same idea as a deterministic `evaluation.xml` runner. Questions stay read-only, independent, and string-comparable. Live SendGrid account data drifts; pin windows or stick to contract/schema facts.
