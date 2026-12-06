# Feature Configuration

Duane Store always runs in multi-user mode. Staff management and the `OWNER`
and `CASHIER` roles are always available. Authentication is required by default.

## Optional features

Set these environment variables before starting the backend:

```text
ENFORCE_AUTH=true
CORS_ORIGIN=
ENABLE_CASH_DRAWER=false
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

`ENFORCE_AUTH` defaults to `true`; set it to `false` only for intentional local
development access.

`CORS_ORIGIN` is empty by default, so cross-origin browser requests are denied.
Set it to a comma-separated list of trusted frontend origins only when the
backend is exposed directly instead of through the frontend proxy.

Cash drawer management is independent and must also be enabled:

```text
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
| Cash drawer | Disabled |
| Staff management and roles | Enabled |

To see the active configuration, request:

```text
GET /api/capabilities
```

Restart the backend after changing these values.
