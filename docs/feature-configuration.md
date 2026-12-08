# Feature Configuration

Retail Management System starts in **multi-user mode**. The owner can use POS, inventory,
sales, transactions, reports, settings, and the dashboard. Authentication is
still required by default.

## Optional features

Set these environment variables before starting the backend:

```text
STORE_OPERATION_MODE=multi_user
ENFORCE_AUTH=true
CORS_ORIGIN=
ENABLE_CASH_DRAWER=true
ENABLE_CUSTOMER_CREDIT=true
ENABLE_SELLING_OPTIONS=true
ENABLE_CUSTOM_AMOUNT_SALES=true
ENABLE_PRODUCT_CATALOG_EXTRAS=true
ENABLE_PRODUCT_IMAGES=true
ENABLE_DATABASE_BACKUP=true
```

The application also requires `PORT`, `DATABASE_PATH`, and `UPLOADS_DIR` when
started through `backend/src/server.js`. See the root README for local and
Docker examples.

`ENFORCE_AUTH` is separate from the store operation mode. It defaults to
`true`; set it to `false` only for intentional local development access.

Use `STORE_OPERATION_MODE=multi_user` to enable staff management and the
`OWNER` and `CASHIER` roles.
Cash drawer management is independent and must also be enabled:

```text
STORE_OPERATION_MODE=multi_user
ENABLE_CASH_DRAWER=true
```

Disabled features stay in the code and database. Their routes return a
`FEATURE_DISABLED` error, and the frontend hides related actions.

The current defaults are:

| Capability | Default |
| --- | --- |
| Customer credit | Enabled |
| Selling options | Enabled |
| Custom amount (“tingi”) sales | Enabled |
| Catalog extras | Enabled |
| Product images | Enabled |
| Database backup | Enabled |
| Cash drawer | Enabled |
| Staff management and roles | Enabled in `multi_user` mode |

To see the active configuration, request:

```text
GET /api/capabilities
```

Restart the backend after changing these values.
