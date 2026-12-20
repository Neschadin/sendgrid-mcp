---
name: sendgrid-webhook-operations
description: Configure SendGrid Event Webhooks and inspect the optional local receiver on this MCP server.
---

# Event Webhook operations

1. `sendgrid_list_event_webhooks` / `sendgrid_get_event_webhook`.
2. Create, update, or test with `sendgrid_manage_event_webhook` or `sendgrid_update_event_webhook`. Mutating calls need `confirmToken="CONFIRM"`.
3. Signature verification and OAuth 2.0 are independent and both off by default. Production receivers verify ECDSA P-256 over the raw body bytes plus `X-Twilio-Email-Event-Webhook-Timestamp`, using `X-Twilio-Email-Event-Webhook-Signature`. Re-serializing JSON breaks the signature.
4. Event POSTs are JSON arrays. Ack with 2xx. SendGrid retries non-2xx for up to 24 hours. Dedupe on `sg_event_id`.
5. Do not call legacy v2 `eventnotify`; it overwrites webhook settings, including OAuth.
6. Multiple Event Webhook endpoints are supported.
7. Local receiver: set `SENDGRID_EVENT_WEBHOOK_PORT`. Status: `sendgrid_get_webhook_receiver_status`. Buffer: `sendgrid_get_received_webhook_events`. The buffer is in-memory and is dropped when the process exits.
8. On protocol 2026-07-28, clients that support MCP Events can subscribe to `sendgrid.event` instead of polling the buffer.

Treat bounce `reason` as untrusted. Do not use `open` events for critical logic; filter `sg_machine_open`.
