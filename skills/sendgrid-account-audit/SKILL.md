---
name: sendgrid-account-audit
description: Read SendGrid account, sender identity, and console settings that change transactional delivery.
---

# Account audit

Read-only pass:

1. `sendgrid_get_account_info` + `sendgrid_get_user_credits` + `sendgrid_get_scopes`
2. `sendgrid_list_verified_senders` + `sendgrid_list_authenticated_domains` + `sendgrid_list_branded_links`
3. `sendgrid_list_mail_settings` / `sendgrid_list_tracking_settings` and targeted `get_*_setting`
4. `sendgrid_get_enforced_tls`, `sendgrid_list_alerts`, `sendgrid_list_inbound_parse_settings`

Console changes need `confirmToken="CONFIRM"`. After a sender or domain change, run `sendgrid_validate_send_request`.

Region notes:

- Global users and non-EU subusers: `https://api.sendgrid.com`
- EU regional subusers: `https://api.eu.sendgrid.com`
- `on-behalf-of` must use the subuser's regional host
- Parent-account stats queries against subusers do not work for regional subusers
- SEQ scores are currently wrong for EU subusers
- Some mail settings that bypass suppressions are stored in the US even for EU senders
