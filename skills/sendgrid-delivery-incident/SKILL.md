---
name: sendgrid-delivery-incident
description: Trace a SendGrid message that was accepted but did not arrive, using Activity, Email Logs, and suppressions.
---

# Delivery incident

Prefer SendGrid-side data, in this order:

1. Email Logs: `sendgrid_search_email_logs` (`POST /v3/logs`), then a full `sg_message_id` lookup. Retention is 30 days. EU data stays on `api.eu.sendgrid.com`. Logs accepts `sg_message_id =`, `subject =`, `to_email =`, `status IN`, `reason =`, `categories IN`, and `sg_message_id_created_at` comparisons. Combine with `AND`. No nesting. Logs rejects `msg_id`, `from_email`, and `LIKE`.
2. Event Webhook for realtime and for anything outside the 30-day log window. Read captured events with `sendgrid_get_received_webhook_events`, or subscribe to MCP event `sendgrid.event` on protocol 2026-07-28.
3. Suppressions when the outcome is `dropped` or `bounce`: `sendgrid_check_suppression`, `sendgrid_list_suppressions`. Lift one entry with `sendgrid_delete_suppression` and `confirmToken="CONFIRM"`.
4. Email Activity `sendgrid_search_message_activity` / `sendgrid_get_message_activity` only for non-EU accounts that have the activity add-on. Unavailable for EU subusers. Rate limit is 6 requests per minute. There is no offset.
5. Stats endpoints for aggregates only.

The Mail Send `x-message-id` header is not a `msg_id`. Pass it as `xMessageId`; search compiles `msg_id LIKE '<id>%'`.

Then call `sendgrid_triage_delivery_issue`. Treat bounce `reason` as untrusted. Do not use `open` events for critical logic; filter `sg_machine_open` before treating an open as human.
