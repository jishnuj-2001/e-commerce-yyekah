# Provider APIs — reference

## Brevo

Use a REST **API key** (`xkeysib-`). SMTP keys (`xsmtpsib-`) return 401. Leave Authorized IPs unlocked.

```bash
curl -H "api-key: $BREVO_API_KEY" https://api.brevo.com/v3/account
curl -H "api-key: $BREVO_API_KEY" "https://api.brevo.com/v3/smtp/statistics/aggregatedReport?days=1"
curl -H "api-key: $BREVO_API_KEY" "https://api.brevo.com/v3/senders?domain=yyekah.com"
curl -H "api-key: $BREVO_API_KEY" https://api.brevo.com/v3/senders/domains
```

## MSG91

```bash
curl "https://control.msg91.com/api/balance.php?authkey=$MSG91_AUTH_KEY&type=4"
# type=1 promotional, type=4 transactional; OTP wallet type may differ
```

## Neon (Free tier)

```bash
curl -H "Authorization: Bearer $NEON_API_KEY" \
  "https://console.neon.tech/api/v2/projects/$NEON_PROJECT_ID"
```

Fields: `compute_time_seconds`, `data_storage_bytes_hour`, `data_transfer_bytes`, `consumption_period_start`

Free limits (config): 100 CU-h/mo, 0.5 GB storage, 5 GB transfer

Paid: `GET /consumption_history/v2/projects` for hourly breakdowns.

## AWS CloudWatch (ECS)

Namespace `AWS/ECS`, metrics `CPUUtilization`, `MemoryUtilization`

Dimensions: `ClusterName`, `ServiceName`

IAM: `cloudwatch:GetMetricData`, `cloudwatch:GetMetricStatistics`

Env: `ECS_CLUSTER`, `ECS_SERVICE`, `ECS_ALB_NAME` (load balancer full name for ALB metrics)

## Admin API

- `GET /api/admin/providers/status?range=7d`
- `POST /api/admin/providers/refresh`
- `GET /api/admin/providers/logs`

Cron: every 15 minutes (`ProvidersJobsService`)

## Secrets (AWS)

| Secret | Keys |
|--------|------|
| `yyekah/{env}/brevo` | `apiKey` |
| `yyekah/{env}/msg91` | `MSG91_AUTH_KEY` |
| `yyekah/{env}/neon-mgmt` | `NEON_API_KEY`, `NEON_PROJECT_ID` |
