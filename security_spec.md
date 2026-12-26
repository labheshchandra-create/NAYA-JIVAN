# Security Specification — Vaidya Vana

## 1. Data Invariants
1. **Owner-Only Control Plane**: Only a verified account matching the configured owner email (`labheshchandra@gmail.com` with `email_verified == true`) or an active entry in `/admins/{uid}` may create, edit, or delete products, edit store settings, read/list/update/delete orders, or manage `/admins`.
2. **Public Catalog Scoping**: Storefront visitors can only `get` or `list` `/products` where `resource.data.isActive == true`. Draft/hidden products are strictly visible only to verified owners.
3. **Order PII Isolation**: `/orders` stores customer name, phone, email, and delivery address. Public visitors have write-only `create` access to submit orders; `get`, `list`, `update`, and `delete` are denied to everyone except verified owners.
4. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` cannot be modified on update. `createdAt` and `updatedAt` must equal `request.time`.
5. **Bounded Payloads & Strict Keys**: Every collection validates `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, `isValidId()` on document path variables, string `.size()` limits, numeric ranges, and bounded `items` list size (`1..25`).
6. **Terminal Order States**: Once an order reaches `delivered` or `cancelled`, only a verified owner can override or correct it.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Product Creation**: `POST /products/p1` without auth token -> DENIED.
2. **Non-Owner Authenticated Product Delete**: `DELETE /products/p1` signed in as `attacker@example.com` -> DENIED.
3. **Unverified Owner Email Spoof**: `POST /products/p1` with `email: "labheshchandra@gmail.com", email_verified: false` -> DENIED.
4. **Shadow Field Injection on Order**: `POST /orders/o1` with valid fields + `isPaid: true` -> DENIED.
5. **Order Status Forgery**: `POST /orders/o1` with `status: "delivered"` instead of `"pending"` -> DENIED.
6. **Guest Reading Customer PII**: `GET /orders/o1` or `LIST /orders` by anonymous or non-owner user -> DENIED.
7. **Self-Assigned Admin Escalation**: `SET /admins/{attackerUid}` with `role: "owner", active: true` -> DENIED.
8. **Poisoned Document ID**: `POST /orders/<150-char-invalid-id$!>` -> DENIED by `isValidId()`.
9. **Oversized Product Description / Resource Exhaustion**: `POST /products/p2` with 20,000-char `description` -> DENIED by `.size() <= 1200`.
10. **Forged Negative Sale Price or Total**: `POST /orders/o2` with `totalAmount: -500` -> DENIED.
11. **Backdated Timestamp Tampering**: `POST /orders/o3` with `createdAt: 2020-01-01` -> DENIED (`!= request.time`).
12. **Hidden Draft Product Scraping**: `LIST /products` without `where('isActive', '==', true)` by non-owner -> DENIED.
