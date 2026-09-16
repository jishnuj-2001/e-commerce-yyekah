# Amazon SES (removed)

Outbound email moved to **Brevo**. See [brevo.md](./brevo.md) and [custom-domain-email.md](./custom-domain-email.md).

The `YyekahSes-*` CDK stack is deleted on the next `run_cdk=true` deploy. Remove leftover SES DKIM CNAMEs and `include:amazonses.com` from Hostinger SPF.
