# Refresh Cognito env (dual pools)

After Auth stack deploy, pull outputs and set:

```bash
aws cloudformation describe-stacks --stack-name YyekahAuth-dev --region ap-south-1 --query "Stacks[0].Outputs"
```

| Env file | Staff (console) | Customer (storefront) |
|----------|-----------------|------------------------|
| `console-ui/.env.local` | `USER_POOL_ID` + `CLIENT_ID` = Staff + ConsoleClient | — |
| `storefront-ui/.env.local` | — | `CUSTOMER_POOL_ID` + `CLIENT_ID` = Customer + StorefrontClient |
| `backend/.env` | `COGNITO_STAFF_USER_POOL_ID`, `COGNITO_CLIENT_ID_CONSOLE` | `COGNITO_CUSTOMER_USER_POOL_ID`, `COGNITO_CLIENT_ID_STOREFRONT` |

Restart API + both Next apps after changing.
