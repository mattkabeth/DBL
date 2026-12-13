# Restore DBBLE signup and confirmation emails

## What is failing

Supabase Auth logs for the DBL project show `429: email rate limit exceeded` / `over_email_send_rate_limit` on signup confirmation requests. In the same hour, two confirmation emails were sent and subsequent attempts were rejected. These are **project-wide email sends**, not an IP limit, so changing IP throttles will not fix this.

Supabase's built-in email provider is limited to two Auth emails per hour across the whole project. That includes confirmation and password-reset email sends. Keep email verification enabled; do not turn on automatic confirmation just to get more test accounts.

## Recommended fix: configure custom SMTP

1. Create an account with an email provider that supports SMTP (for example, Resend, Brevo, or SendGrid).
2. Verify a sending domain you control with that provider. Add the DNS records it provides (usually SPF and DKIM; follow the provider's current instructions).
3. In Supabase Dashboard, open the DBL project, then **Authentication → SMTP Settings**.
4. Enable custom SMTP and enter the provider's SMTP host, port, username, password/API key, sender name, and sender email address.
5. Send a test email from the dashboard and confirm it arrives.
6. Open **Authentication → Rate Limits**. With custom SMTP configured, set an email-send limit suitable for a small private beta. Keep a real limit in place; do not disable abuse protection.

Do not paste SMTP passwords or API keys into chat, GitHub commits, or frontend code. Store them only in the provider/Supabase settings.

## Temporary testing guidance

Until custom SMTP is configured, Supabase's built-in email quota can block signups for every tester once the two-email hourly allowance is used. Wait for the allowance to refill before sending another confirmation, and avoid repeated signup/resend attempts. Existing confirmed accounts can still sign in. The IP-rate-limit setting is not the cause of this particular error.

## Official references

- Supabase Auth rate limits: https://supabase.com/docs/guides/auth/rate-limits
- Change Auth rate limits: https://supabase.com/docs/guides/auth/rate-limits/change
- Custom SMTP: https://supabase.com/docs/guides/auth/auth-smtp
