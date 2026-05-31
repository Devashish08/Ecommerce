# Codex Goal: Complete Production-Grade Multi-Shop Ecommerce MVP

Use this file to create and drive a Codex goal for this repository.

The goal is not limited to P0/P1. The goal is to complete the full production
MVP described by `.agents/architecture.md` and the full backlog in
`.agents/implementation.md`, phase by phase, until the documented definition of
done is satisfied.

## Required Reading Order

Before creating or executing the goal, read:

1. `.agents/architecture.md`
2. `.agents/implementation.md`
3. `.agents/goal.md`

Treat `.agents/architecture.md` as the source of truth. Treat
`.agents/claude_plan.md` and `.agents/codex_plan.md` as archived references
only.

## Goal Objective

Build the Ecommerce repository into a production-ready MVP for a multi-shop
local ecommerce platform.

The MVP is complete when:

- Customers can browse shop-specific storefronts.
- Customers can add/update/remove cart items.
- Customers can checkout as guest or logged-in users.
- Customers can view order detail and cancel eligible orders.
- Shop admins can manage products, categories, shop settings, inquiries, and
  order workflow for only their assigned shop.
- The platform owner has a safe bootstrap or UI path to create shops and assign
  shop admins.
- Security, testing, observability, setup, and deployment requirements from
  `.agents/architecture.md` and `.agents/implementation.md` are completed or
  explicitly deferred with documented reason.

## Non-Negotiable Rules

- Use `.agents/architecture.md` as the decision source.
- Work through `.agents/implementation.md` phase by phase.
- Update `.agents/implementation.md` checkboxes as tasks are completed.
- Do not mark a task complete unless verified or explicitly documented as not
  runnable.
- After each phase is completed and verified, create a git commit for that
  phase before starting the next phase.
- Keep MVP payments to COD and pay-at-store.
- Keep Paytm, UPI QR, true variants, coupons, reviews, i18n, and advanced
  analytics out of MVP unless the user explicitly changes scope.
- Keep checkout per shop.
- Enforce shop isolation server-side.
- Do not trust `shop_id`, role, price, stock, payment status, order status, or
  totals from frontend input.
- Preserve guest checkout.
- Keep money units consistent across frontend, backend, and database.
- Prefer small, verified changes over broad rewrites.
- Preserve user changes in dirty worktrees.
- Avoid speculative refactors.

## Execution Strategy

Work in phases, but the goal remains active until all MVP phases are complete.

### Phase A - Stabilize Foundation

Source: `.agents/implementation.md` Phase 0 and Phase 1.

Tasks:

- Fix documentation and local setup.
- Resolve Postgres port/env mismatch.
- Verify migrations.
- Add seed/bootstrap path.
- Make backend and frontend runnable from a clean checkout.

Exit criteria:

- Local DB, backend, and frontend can run.
- Migrations apply cleanly.
- Seed/bootstrap path exists and is documented.
- Health check passes.

### Phase B - Fix P0/P1 Integration Blockers

Source: `.agents/implementation.md` Phase 2.

Tasks:

- Add global frontend auth initialization.
- Normalize frontend/backend API response contracts.
- Fix cart item ID usage.
- Align checkout totals with backend-calculated order totals.
- Fix missing account order detail route/link.
- Resolve missing image upload contract.

Exit criteria:

- Public shop pages show real backend categories and products.
- Cart add/update/remove/clear works after refresh.
- Guest checkout creates a viewable order.
- Logged-in auth/account/admin flows do not hang.
- Checkout total equals saved order total.

### Phase C - Complete MVP Customer and Admin Features

Source: `.agents/implementation.md` Phase 3 and Phase 4.

Tasks:

- Complete product CRUD.
- Complete category CRUD.
- Complete image upload or approved image URL strategy.
- Complete shop settings validation and checkout integration.
- Complete order workflow and payment collection state.
- Complete super-admin bootstrap or UI.
- Complete account order detail, addresses, wishlist, and customer flows.
- Add policy/support pages.

Exit criteria:

- Customer can complete full guest and logged-in purchase flows.
- Shop admin can operate catalog, settings, inquiries, and orders.
- Platform owner can bootstrap shops/admins safely.

### Phase D - Security, Tests, and Production Hardening

Source: `.agents/implementation.md` Phase 5 and Phase 6.

Tasks:

- Add backend tests for auth, RBAC, shop isolation, cart, order creation, stock,
  status transitions, guest tokens, admin scope, and super-admin scope.
- Add frontend tests for API normalization, auth state, cart, checkout, and
  admin forms where practical.
- Add audit logs for admin and super-admin mutations.
- Harden validation, CORS, production error behavior, uploads, rate limits, and
  secret handling.
- Add browser smoke tests for critical flows.

Exit criteria:

- Security-sensitive flows have tests.
- Cross-shop access attempts fail.
- Frontend lint/build pass.
- Backend tests pass.
- Browser smoke flow passes.
- Production config fails closed where appropriate.

### Phase E - Deployment Readiness

Source: `.agents/implementation.md` Phase 7.

Tasks:

- Prepare frontend deployment instructions.
- Prepare backend deployment instructions.
- Document migration, seed/bootstrap, rollback, backup, and restore process.
- Add observability and launch checklist.
- Verify production-like test order flow if environment is available.

Exit criteria:

- Deployment docs are repeatable.
- Launch checklist is satisfied or explicitly marked pending with reason.
- No known P0/P1 blockers remain.

### Phase F - Post-MVP Boundary

Source: `.agents/implementation.md` Phase 8.

Do not implement post-MVP items unless MVP definition of done is complete or
the user explicitly reprioritizes.

## Required Verification

Use the most focused checks possible after each work slice. Before final goal
completion, run the full verification set.

Backend:

```bash
cd backend && go test ./...
docker build -f backend/Dockerfile -t ecommerce-api:local .
```

If local Go is unavailable:

```bash
docker run --rm -v "$PWD":/app -w /app/backend golang:1.25.10 go test ./...
```

Frontend:

```bash
cd frontend && npm run lint
cd frontend && npm test
cd frontend && npm run build
```

Repo:

```bash
git diff --check
./scripts/check_dependency_vulnerabilities.sh
```

Database:

```bash
docker compose up -d
set -a && source backend/.env && set +a
./backend/scripts/migrate_psql.sh
```

Browser smoke:

- Visit `/`.
- Visit seeded shop `/<shop-slug>`.
- Browse category.
- View product.
- Add product to cart.
- Update and remove cart item.
- Checkout as guest.
- View guest order detail.
- Login as customer if test auth is available.
- View account order history.
- Login as shop admin if test auth is available.
- Update order status.
- Verify customer-facing order status changed.

## Definition of Done

The Codex goal is complete only when:

- `.agents/implementation.md` MVP, security, test, and deployment readiness
  tasks are complete, or each incomplete item is explicitly deferred with a
  reason accepted by the user.
- `.agents/architecture.md` remains the source of truth and any architecture
  change is documented there.
- All known app-breaking blockers are fixed.
- Local setup is documented and verified.
- Migrations and seed/bootstrap are documented and verified.
- Backend tests pass.
- Frontend lint and build pass.
- Core browser smoke flow passes.
- Shop-admin cross-shop isolation is tested.
- Guest order access is tested.
- Production deployment/runbook docs are sufficient for a clean checkout.

Do not mark the goal complete just because P0/P1 is done. P0/P1 completion is
only an early milestone.

## Stop and Ask Conditions

Pause and ask the user before changing:

- Payment scope from COD/pay-at-store to online payment.
- Delivery model from local/manual to provider-integrated shipping.
- Auth provider.
- Hosting provider.
- Database technology.
- Tenant model.
- Money unit convention if migration/data impact is significant.
- True product variants moving into MVP.
- Multi-language support moving into MVP.

Otherwise, proceed with conservative, repo-consistent implementation.

## Codex Start Prompt

Use this prompt to start the goal:

```text
Create a Codex goal for this repo using `.agents/goal.md`.

First read:
1. `.agents/architecture.md`
2. `.agents/implementation.md`
3. `.agents/goal.md`

Treat `.agents/architecture.md` as the source of truth. Treat `.agents/claude_plan.md` and `.agents/codex_plan.md` as archived references only.

Goal objective:
Build the full production-grade multi-shop Ecommerce MVP described in `.agents/goal.md`, following `.agents/implementation.md` phase by phase until the complete definition of done is satisfied.

Do not stop after P0/P1. P0/P1 are early stabilization milestones only. Continue through the full implementation backlog: foundation, integration blockers, customer/admin MVP completion, security hardening, tests, deployment readiness, and launch checklist.

Work surgically. Before editing, inspect the relevant files. After each completed slice, update `.agents/implementation.md` checkboxes and run focused verification. Keep `.agents/architecture.md` as the governing architecture. If a requested change conflicts with it, pause and ask before changing architecture.
```
