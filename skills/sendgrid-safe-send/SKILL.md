---
name: sendgrid-safe-send
description: Validate a SendGrid transactional send, then enqueue it only after preflight has no blockers.
---

# Safe SendGrid send

Use this when the user wants to send transactional mail through this server.

1. Call `sendgrid_validate_send_request` with the `/v3/mail/send` payload.
2. If the report has blockers, stop and fix them. Do not call a send tool.
3. Prefer `sendgrid_send_with_preflight`. `sendgrid_send_email_advanced` skips those checks.
4. `POST /v3/mail/send` returning `202` with an empty body means queued, not delivered. Delivery is async.
5. `mail_settings.sandbox_mode.enable=true` validates and returns `200`. It does not send.
6. `send_at` is Unix seconds, at most 72 hours ahead. Cancel only a send that already has a batch id from `POST /v3/mail/batch`.
7. Dynamic template ids start with `d-`. Omit `content` when `template_id` is set.
8. Recipients in the same `to` array of one personalization can see each other. Use one personalization per recipient for private sends.
9. On API failure, call `sendgrid_classify_sendgrid_error`. On delivery doubts, follow the delivery-incident skill.

Send tools can enqueue real mail. `READ_ONLY=true` blocks them.

If a send call may be retried after a lost reply, pass the same `idempotencyKey` and the same arguments. Without a key, a second call sends again.
