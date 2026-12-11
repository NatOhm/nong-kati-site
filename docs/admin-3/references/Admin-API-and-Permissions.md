# Endpoint and role appendix

Baseline is local revision `d1e260a`. Candidate is `3752bb7` on Business Operations 01. Method presence is derived from exported handlers. A route can still be disabled or gated. Scope includes admin, auth and adjacent account, wallet, payments and notifications routes.

| Method and route | Baseline | Candidate |
|---|---|---|
| `DELETE /api/v1/admin/categories/[id]` | Present | Present |
| `DELETE /api/v1/admin/coupons/[id]` | Present | Present |
| `DELETE /api/v1/admin/hero-slides/[id]` | Present | Present |
| `DELETE /api/v1/admin/products/[id]` | Present | Present |
| `DELETE /api/v1/admin/promotions` | Present | Present |
| `DELETE /api/v1/admin/promotions/[id]` | Present | Present |
| `DELETE /api/v1/admin/tags/[id]` | Present | Present |
| `GET /api/v1/account/codes` | Present | Present |
| `GET /api/v1/account/documents` | Present | Present |
| `GET /api/v1/account/support` | Present | Present |
| `GET /api/v1/admin/announcement` | Present | Present |
| `GET /api/v1/admin/audit-log` | Present | Present |
| `GET /api/v1/admin/categories` | Present | Present |
| `GET /api/v1/admin/coupons` | Present | Present |
| `GET /api/v1/admin/customers` | Present | Present |
| `GET /api/v1/admin/customers/[id]` | Present | Present |
| `GET /api/v1/admin/customers/[id]/history` | Present | Present |
| `GET /api/v1/admin/dashboard` | Present | Present |
| `GET /api/v1/admin/delivery-templates` | Present | Present |
| `GET /api/v1/admin/delivery-templates/[id]` | Present | Present |
| `GET /api/v1/admin/delivery-templates/[id]/versions` | Present | Present |
| `GET /api/v1/admin/delivery-templates/[id]/versions/[version]` | Present | Present |
| `GET /api/v1/admin/hero-slides` | Present | Present |
| `GET /api/v1/admin/inventory` | Present | Present |
| `GET /api/v1/admin/inventory/codes/[id]/reveal` | Present | Present |
| `GET /api/v1/admin/inventory/variants/[variantId]/codes` | Present | Present |
| `GET /api/v1/admin/orders` | Present | Present |
| `GET /api/v1/admin/orders/[id]` | Present | Present |
| `GET /api/v1/admin/orders/[id]/delivery` | Present | Present |
| `GET /api/v1/admin/orders/search` | Present | Present |
| `GET /api/v1/admin/products` | Present | Present |
| `GET /api/v1/admin/promotions` | Present | Present |
| `GET /api/v1/admin/promotions/[id]` | Present | Present |
| `GET /api/v1/admin/reconciliation` | Present | Present |
| `GET /api/v1/admin/reports/customer-sales` | Present | Present |
| `GET /api/v1/admin/reports/customer-sales/export` | Present | Present |
| `GET /api/v1/admin/reports/slow-stock` | Present | Present |
| `GET /api/v1/admin/settings/faq` | Present | Present |
| `GET /api/v1/admin/settings/[key]` | Present | Present |
| `GET /api/v1/admin/settings/og-share` | Present | Present |
| `GET /api/v1/admin/settings/product-frames` | Present | Present |
| `GET /api/v1/admin/settings/promo-banner` | Present | Present |
| `GET /api/v1/admin/settings/tax-invoice` | Present | Present |
| `GET /api/v1/admin/settings/trust-badges` | Present | Present |
| `GET /api/v1/admin/settings/vat` | Present | Present |
| `GET /api/v1/admin/staff` | Present | Present |
| `GET /api/v1/admin/tags` | Present | Present |
| `GET /api/v1/admin/tickets` | Present | Present |
| `GET /api/v1/admin/tickets/[id]` | Present | Present |
| `GET /api/v1/admin/tickets/unread` | — | Present |
| `GET /api/v1/admin/topups` | Present | Present |
| `GET /api/v1/auth/admin/me` | Present | Present |
| `GET /api/v1/auth/me` | Present | Present |
| `GET /api/v1/auth/oauth` | Present | Present |
| `GET /api/v1/auth/oauth/[provider]` | Present | Present |
| `GET /api/v1/auth/oauth/[provider]/callback` | Present | Present |
| `GET /api/v1/auth/phone-otp` | Present | Present |
| `GET /api/v1/notifications` | Present | Present |
| `GET /api/v1/payments/[id]/status` | Present | Present |
| `GET /api/v1/payments/manual-info` | Present | Present |
| `GET /api/v1/payments/slip-download/[key]` | Present | Present |
| `GET /api/v1/payments/slip-verify` | Present | Present |
| `GET /api/v1/wallet` | Present | Present |
| `PATCH /api/v1/admin/coupons/[id]` | Present | Present |
| `PATCH /api/v1/admin/customers/[id]` | Present | Present |
| `PATCH /api/v1/admin/customers/[id]/block` | Present | Present |
| `PATCH /api/v1/admin/delivery-templates/[id]` | Present | Present |
| `PATCH /api/v1/admin/inventory/codes/[id]` | Present | Present |
| `PATCH /api/v1/admin/inventory/codes/[id]/void` | Present | Present |
| `PATCH /api/v1/admin/products/[id]` | Present | Present |
| `PATCH /api/v1/admin/promotions` | Present | Present |
| `PATCH /api/v1/admin/promotions/[id]` | Present | Present |
| `PATCH /api/v1/admin/staff/[id]` | Present | Present |
| `PATCH /api/v1/admin/tags/[id]` | Present | Present |
| `PATCH /api/v1/admin/tickets/[id]` | Present | Present |
| `PATCH /api/v1/admin/variants/[id]` | Present | Present |
| `PATCH /api/v1/auth/me` | Present | Present |
| `POST /api/v1/account/documents` | Present | Present |
| `POST /api/v1/account/support` | Present | Present |
| `POST /api/v1/admin/categories` | Present | Present |
| `POST /api/v1/admin/coupons` | Present | Present |
| `POST /api/v1/admin/delivery-templates` | Present | Present |
| `POST /api/v1/admin/delivery-templates/[id]/copy` | Present | Present |
| `POST /api/v1/admin/delivery-templates/[id]/versions` | Present | Present |
| `POST /api/v1/admin/dev-seed` | Present | Present |
| `POST /api/v1/admin/hero-slides` | Present | Present |
| `POST /api/v1/admin/inventory` | Present | Present |
| `POST /api/v1/admin/orders/[id]/assign-code` | Present | Present |
| `POST /api/v1/admin/orders/[id]/refund` | Present | Present |
| `POST /api/v1/admin/orders/[id]/resend-email` | Present | Present |
| `POST /api/v1/admin/orders/[id]/verify-payment` | Present | Present |
| `POST /api/v1/admin/pricing/bulk` | Present | Present |
| `POST /api/v1/admin/products` | Present | Present |
| `POST /api/v1/admin/products/[id]/duplicate` | Present | Present |
| `POST /api/v1/admin/products/import` | Present | Present |
| `POST /api/v1/admin/products/publish` | Present | Present |
| `POST /api/v1/admin/promotions` | Present | Present |
| `POST /api/v1/admin/reconciliation/[id]/rerun-fulfilment` | Present | Present |
| `POST /api/v1/admin/settings/discord-test` | Present | Present |
| `POST /api/v1/admin/settings/slip-account` | Present | Present |
| `POST /api/v1/admin/staff` | Present | Present |
| `POST /api/v1/admin/staff/[id]` | Present | Present |
| `POST /api/v1/admin/stock/bulk` | Present | Present |
| `POST /api/v1/admin/stock/bulk-void` | Present | Present |
| `POST /api/v1/admin/stock/record` | Present | Present |
| `POST /api/v1/admin/tags` | Present | Present |
| `POST /api/v1/admin/topups/[id]` | Present | Present |
| `POST /api/v1/admin/upload` | Present | Present |
| `POST /api/v1/auth/admin/2fa` | Present | Present |
| `POST /api/v1/auth/admin/change-password` | Present | Present |
| `POST /api/v1/auth/admin/login` | Present | Present |
| `POST /api/v1/auth/admin/logout` | Present | Present |
| `POST /api/v1/auth/admin/refresh` | Present | Present |
| `POST /api/v1/auth/forgot-password` | Present | Present |
| `POST /api/v1/auth/login` | Present | Present |
| `POST /api/v1/auth/logout` | Present | Present |
| `POST /api/v1/auth/magic-link` | Present | Present |
| `POST /api/v1/auth/magic-link/consume` | Present | Present |
| `POST /api/v1/auth/phone-otp` | Present | Present |
| `POST /api/v1/auth/phone-otp/verify` | Present | Present |
| `POST /api/v1/auth/register` | Present | Present |
| `POST /api/v1/auth/reset-password` | Present | Present |
| `POST /api/v1/notifications` | Present | Present |
| `POST /api/v1/payments/initiate` | Present | Present |
| `POST /api/v1/payments/slip-upload` | Present | Present |
| `POST /api/v1/payments/slip-verify` | Present | Present |
| `POST /api/v1/wallet/topups` | Present | Present |
| `PUT /api/v1/admin/announcement` | Present | Present |
| `PUT /api/v1/admin/categories/[id]` | Present | Present |
| `PUT /api/v1/admin/hero-slides/[id]` | Present | Present |
| `PUT /api/v1/admin/products/[id]` | Present | Present |
| `PUT /api/v1/admin/reports/slow-stock` | Present | Present |
| `PUT /api/v1/admin/settings/faq` | Present | Present |
| `PUT /api/v1/admin/settings/[key]` | Present | Present |
| `PUT /api/v1/admin/settings/og-share` | Present | Present |
| `PUT /api/v1/admin/settings/product-frames` | Present | Present |
| `PUT /api/v1/admin/settings/promo-banner` | Present | Present |
| `PUT /api/v1/admin/settings/tax-invoice` | Present | Present |
| `PUT /api/v1/admin/settings/trust-badges` | Present | Present |
| `PUT /api/v1/admin/settings/vat` | Present | Present |

## Role registry · d1e260a

- **super_admin** · `products:read`, `products:write`, `products:publish`, `products:delete`, `categories:read`, `categories:write`, `inventory:read`, `inventory:upload`, `inventory:void`, `inventory:export`, `inventory:reveal`, `templates:read`, `templates:write`, `orders:read`, `orders:read:full`, `orders:write`, `orders:refund`, `orders:export`, `orders:delivery:reveal`, `customers:read`, `customers:read:full`, `customers:block`, `customers:write`, `tickets:read`, `tickets:write`, `topups:read`, `reviews:read`, `reviews:moderate`, `coupons:read`, `coupons:write`, `coupons:delete`, `promotions:read`, `promotions:write`, `promotions:delete`, `dashboard:read`, `reports:read`, `reports:export`, `staff:read`, `staff:write`, `staff:deactivate`, `staff:reset-2fa`, `audit:read`, `audit:export`, `settings:read`, `settings:write`, `pdpa:read`, `pdpa:action`
- **catalogue_manager** · `products:read`, `products:write`, `products:publish`, `products:delete`, `categories:read`, `categories:write`, `inventory:read`, `inventory:upload`, `inventory:void`, `inventory:export`, `templates:read`, `templates:write`, `coupons:read`, `coupons:write`, `coupons:delete`, `promotions:read`, `promotions:write`, `promotions:delete`, `dashboard:read`, `reports:read`, `reports:export`, `customers:read`, `customers:block`, `customers:write`
- **order_manager** · `dashboard:read`, `orders:read`, `orders:read:full`, `orders:write`, `orders:delivery:reveal`, `orders:refund`, `orders:export`, `customers:read`, `customers:read:full`, `customers:block`, `customers:write`, `tickets:read`, `tickets:write`
- **finance_viewer** · `orders:read`, `orders:read:full`, `orders:export`, `reports:read`, `reports:export`, `dashboard:read`
- **support_agent** · `orders:read`, `orders:delivery:reveal`, `customers:read`, `tickets:read`, `tickets:write`, `topups:read`, `reviews:read`, `dashboard:read`
- **marketing_manager** · `products:read`, `categories:read`, `coupons:read`, `coupons:write`, `coupons:delete`, `promotions:read`, `promotions:write`, `promotions:delete`, `reports:read`, `dashboard:read`

### Declared route-permission registry

The registry contains reserved or unbuilt entries. Compare with actual method presence above and verify handler guards before integration.

- `GET /api/v1/admin/announcement` · `settings:read`
- `PUT /api/v1/admin/announcement` · `settings:write`
- `GET /api/v1/admin/audit-log` · `audit:read`
- `GET /api/v1/admin/categories` · `categories:read`
- `POST /api/v1/admin/categories` · `categories:write`
- `GET /api/v1/admin/coupons` · `coupons:read`
- `POST /api/v1/admin/coupons` · `coupons:write`
- `GET /api/v1/admin/customers` · `customers:read`
- `GET /api/v1/admin/customers/:id` · `customers:read`
- `GET /api/v1/admin/customers/:id/history` · `customers:read`
- `PATCH /api/v1/admin/customers/:id/block` · `customers:block`
- `POST /api/v1/admin/orders/:id/gateway-verify` · `orders:write`
- `PATCH /api/v1/admin/customers/:id/tier` · `customers:write`
- `GET /api/v1/admin/dashboard` · `dashboard:read`
- `GET /api/v1/admin/dashboard/stats` · `dashboard:read`
- `GET /api/v1/admin/inventory` · `inventory:read`
- `POST /api/v1/admin/inventory` · `inventory:upload`
- `POST /api/v1/admin/stock/bulk` · `inventory:upload`
- `POST /api/v1/admin/stock/record` · `inventory:upload`
- `GET /api/v1/admin/delivery-templates` · `templates:read`
- `POST /api/v1/admin/delivery-templates` · `templates:write`
- `GET /api/v1/admin/delivery-templates/:id` · `templates:read`
- `PATCH /api/v1/admin/delivery-templates/:id` · `templates:write`
- `GET /api/v1/admin/delivery-templates/:id/versions` · `templates:read`
- `POST /api/v1/admin/delivery-templates/:id/versions` · `templates:write`
- `GET /api/v1/admin/delivery-templates/:id/versions/:version` · `templates:read`
- `POST /api/v1/admin/delivery-templates/:id/copy` · `templates:write`
- `POST /api/v1/admin/stock/bulk-void` · `inventory:void`
- `POST /api/v1/admin/inventory/:id/upload` · `inventory:upload`
- `POST /api/v1/admin/inventory/:id/codes` · `inventory:upload`
- `GET /api/v1/admin/orders` · `orders:read`
- `GET /api/v1/admin/orders/:id` · `orders:read`
- `GET /api/v1/admin/orders/search` · `orders:read`
- `GET /api/v1/admin/orders/:id/delivery` · `orders:delivery:reveal`
- `POST /api/v1/admin/orders/:id/assign-code` · `orders:write`
- `POST /api/v1/admin/orders/:id/refund` · `orders:refund`
- `POST /api/v1/admin/orders/:id/resend-email` · `orders:write`
- `POST /api/v1/admin/orders/:id/verify-payment` · `orders:write`
- `GET /api/v1/admin/products` · `products:read`
- `POST /api/v1/admin/products` · `products:write`
- `PUT /api/v1/admin/products/:id` · `products:write`
- `PATCH /api/v1/admin/products/:id` · `products:write`
- `POST /api/v1/admin/products/:id/duplicate` · `products:write`
- `DELETE /api/v1/admin/products/:id` · `products:delete`
- `PATCH /api/v1/admin/products/:id/status` · `products:write`
- `GET /api/v1/admin/reports/customer-sales` · `reports:read`
- `GET /api/v1/admin/reports/customer-sales/export` · `reports:export`
- `GET /api/v1/admin/settings/vat` · `settings:read`
- `PUT /api/v1/admin/settings/vat` · `settings:write`
- `GET /api/v1/admin/settings/faq` · `settings:read`
- `PUT /api/v1/admin/settings/faq` · `settings:write`
- `GET /api/v1/admin/settings/trust-badges` · `settings:read`
- `PUT /api/v1/admin/settings/trust-badges` · `settings:write`
- `GET /api/v1/admin/settings/og-share` · `settings:read`
- `PUT /api/v1/admin/settings/og-share` · `settings:write`
- `POST /api/v1/admin/settings/discord-test` · `settings:write`
- `POST /api/v1/admin/settings/slip-account` · `settings:write`
- `GET /api/v1/admin/staff` · `staff:read`
- `PATCH /api/v1/admin/staff/:id/role` · `staff:write`
- `PATCH /api/v1/admin/staff/:id/deactivate` · `staff:deactivate`
- `GET /api/v1/admin/tickets` · `tickets:read`
- `GET /api/v1/admin/topups` · `topups:read`

## Role registry · feature/2.0-business-operations-01

- **super_admin** · `products:read`, `products:write`, `products:publish`, `products:delete`, `categories:read`, `categories:write`, `inventory:read`, `inventory:upload`, `inventory:void`, `inventory:export`, `inventory:reveal`, `templates:read`, `templates:write`, `orders:read`, `orders:read:full`, `orders:write`, `orders:refund`, `orders:export`, `orders:delivery:reveal`, `customers:read`, `customers:read:full`, `customers:block`, `customers:write`, `tickets:read`, `tickets:write`, `topups:read`, `reviews:read`, `reviews:moderate`, `coupons:read`, `coupons:write`, `coupons:delete`, `promotions:read`, `promotions:write`, `promotions:delete`, `dashboard:read`, `reports:read`, `reports:export`, `staff:read`, `staff:write`, `staff:deactivate`, `staff:reset-2fa`, `audit:read`, `audit:export`, `settings:read`, `settings:write`, `pdpa:read`, `pdpa:action`
- **catalogue_manager** · `products:read`, `products:write`, `products:publish`, `products:delete`, `categories:read`, `categories:write`, `inventory:read`, `inventory:upload`, `inventory:void`, `inventory:export`, `templates:read`, `templates:write`, `coupons:read`, `coupons:write`, `coupons:delete`, `promotions:read`, `promotions:write`, `promotions:delete`, `dashboard:read`, `reports:read`, `reports:export`, `customers:read`, `customers:block`, `customers:write`
- **order_manager** · `dashboard:read`, `orders:read`, `orders:read:full`, `orders:write`, `orders:delivery:reveal`, `orders:refund`, `orders:export`, `customers:read`, `customers:read:full`, `customers:block`, `customers:write`, `tickets:read`, `tickets:write`
- **finance_viewer** · `orders:read`, `orders:read:full`, `orders:export`, `reports:read`, `reports:export`, `dashboard:read`
- **support_agent** · `orders:read`, `orders:delivery:reveal`, `customers:read`, `tickets:read`, `tickets:write`, `topups:read`, `reviews:read`, `dashboard:read`
- **marketing_manager** · `products:read`, `categories:read`, `coupons:read`, `coupons:write`, `coupons:delete`, `promotions:read`, `promotions:write`, `promotions:delete`, `reports:read`, `dashboard:read`

### Declared route-permission registry

The registry contains reserved or unbuilt entries. Compare with actual method presence above and verify handler guards before integration.

- `GET /api/v1/admin/announcement` · `settings:read`
- `PUT /api/v1/admin/announcement` · `settings:write`
- `GET /api/v1/admin/audit-log` · `audit:read`
- `GET /api/v1/admin/categories` · `categories:read`
- `POST /api/v1/admin/categories` · `categories:write`
- `GET /api/v1/admin/coupons` · `coupons:read`
- `POST /api/v1/admin/coupons` · `coupons:write`
- `GET /api/v1/admin/customers` · `customers:read`
- `GET /api/v1/admin/customers/:id` · `customers:read`
- `GET /api/v1/admin/customers/:id/history` · `customers:read`
- `PATCH /api/v1/admin/customers/:id/block` · `customers:block`
- `POST /api/v1/admin/orders/:id/gateway-verify` · `orders:write`
- `PATCH /api/v1/admin/customers/:id/tier` · `customers:write`
- `GET /api/v1/admin/dashboard` · `dashboard:read`
- `GET /api/v1/admin/dashboard/stats` · `dashboard:read`
- `GET /api/v1/admin/inventory` · `inventory:read`
- `POST /api/v1/admin/inventory` · `inventory:upload`
- `POST /api/v1/admin/stock/bulk` · `inventory:upload`
- `POST /api/v1/admin/stock/record` · `inventory:upload`
- `GET /api/v1/admin/delivery-templates` · `templates:read`
- `POST /api/v1/admin/delivery-templates` · `templates:write`
- `GET /api/v1/admin/delivery-templates/:id` · `templates:read`
- `PATCH /api/v1/admin/delivery-templates/:id` · `templates:write`
- `GET /api/v1/admin/delivery-templates/:id/versions` · `templates:read`
- `POST /api/v1/admin/delivery-templates/:id/versions` · `templates:write`
- `GET /api/v1/admin/delivery-templates/:id/versions/:version` · `templates:read`
- `POST /api/v1/admin/delivery-templates/:id/copy` · `templates:write`
- `POST /api/v1/admin/stock/bulk-void` · `inventory:void`
- `POST /api/v1/admin/inventory/:id/upload` · `inventory:upload`
- `POST /api/v1/admin/inventory/:id/codes` · `inventory:upload`
- `GET /api/v1/admin/orders` · `orders:read`
- `GET /api/v1/admin/orders/:id` · `orders:read`
- `GET /api/v1/admin/orders/search` · `orders:read`
- `GET /api/v1/admin/orders/:id/delivery` · `orders:delivery:reveal`
- `POST /api/v1/admin/orders/:id/assign-code` · `orders:write`
- `POST /api/v1/admin/orders/:id/refund` · `orders:refund`
- `POST /api/v1/admin/orders/:id/resend-email` · `orders:write`
- `POST /api/v1/admin/orders/:id/verify-payment` · `orders:write`
- `GET /api/v1/admin/products` · `products:read`
- `POST /api/v1/admin/products` · `products:write`
- `PUT /api/v1/admin/products/:id` · `products:write`
- `PATCH /api/v1/admin/products/:id` · `products:write`
- `POST /api/v1/admin/products/:id/duplicate` · `products:write`
- `DELETE /api/v1/admin/products/:id` · `products:delete`
- `PATCH /api/v1/admin/products/:id/status` · `products:write`
- `GET /api/v1/admin/reports/customer-sales` · `reports:read`
- `GET /api/v1/admin/reports/customer-sales/export` · `reports:export`
- `GET /api/v1/admin/settings/vat` · `settings:read`
- `PUT /api/v1/admin/settings/vat` · `settings:write`
- `GET /api/v1/admin/settings/faq` · `settings:read`
- `PUT /api/v1/admin/settings/faq` · `settings:write`
- `GET /api/v1/admin/settings/trust-badges` · `settings:read`
- `PUT /api/v1/admin/settings/trust-badges` · `settings:write`
- `GET /api/v1/admin/settings/og-share` · `settings:read`
- `PUT /api/v1/admin/settings/og-share` · `settings:write`
- `POST /api/v1/admin/settings/discord-test` · `settings:write`
- `POST /api/v1/admin/settings/slip-account` · `settings:write`
- `GET /api/v1/admin/staff` · `staff:read`
- `PATCH /api/v1/admin/staff/:id/role` · `staff:write`
- `PATCH /api/v1/admin/staff/:id/deactivate` · `staff:deactivate`
- `GET /api/v1/admin/tickets` · `tickets:read`
- `GET /api/v1/admin/topups` · `topups:read`
