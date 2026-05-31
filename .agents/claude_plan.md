# Multi-Shop E-commerce Platform - Final Implementation Plan

## Project Summary

**What we're building:** A multi-tenant e-commerce SaaS platform where shop owners can register, create their shop, add products, and serve customers.

**Architecture:** Single codebase, multi-tenant (shop_id based isolation)

**URL Pattern:** `yoursite.com/shop-name` (path-based, shops are isolated)

**Reserved Slugs:** `admin`, `auth`, `account`, `api`, `cart`, `checkout` (no shop can use these)

---

## Confirmed Requirements

### Tech Stack
| Layer | Technology |
|-------|------------|
| Frontend | Next.js 14+ (App Router) |
| Backend | Go (Golang) with Gin |
| Database | PostgreSQL |
| Auth | Firebase (Phone OTP + Google) |
| Hosting | Vercel (frontend) + Railway (backend) |
| Image Storage | Cloudinary (free tier) |

### Payment Methods
- Cash on Delivery (COD)
- Pay at Store (pickup)
- UPI via shop's own QR code (displayed at checkout, manual confirmation by admin)

### Delivery
- Pickup from store
- Third-party courier (Rapido/Porter - manual coordination)
- Local area only (same city)
- Delivery fee: paid by customer (shown as separate line item)
- Delivery fee rules: flat fee / free above ₹X / by pincode (configurable per shop)

### Authentication
- Phone + OTP (Firebase)
- Google Sign-in (Firebase)
- Guest checkout allowed (no forced login)

### Languages
- English, Hindi, Kannada (i18n support)
- Currency: INR (₹) only

---

## User Roles

### 1. Super Admin (Platform Owner)
- Create/manage shops
- Create/assign shop admins to shops
- View all orders/products across shops
- Moderate: deactivate products/shops, remove illegal/offensive items
- Global settings management

### 2. Shop Admin (Shopkeeper)
- Access limited to their own shop only
- Manage products, categories, inventory
- Process orders, update statuses
- Configure shop settings (WhatsApp, delivery rules, UPI QR)

### 3. Customer
- Browse shop products
- Add to cart, checkout
- Track orders
- Manage addresses (if logged in)

---

## Database Schema

```sql
-- Core Tables

shops
├── id (UUID, PK)
├── owner_id (FK → users)
├── name
├── slug (unique, for URL)
├── logo_url
├── description
├── contact_phone
├── contact_email
├── whatsapp_number (shop-specific support)
├── address
├── city
├── pincode
├── upi_qr_url (shop's payment QR)
├── is_active
├── settings (JSONB: delivery_fee_rule, serviceable_pincodes, pickup_hours, languages, etc.)
├── created_at
└── updated_at

users
├── id (UUID, PK)
├── firebase_uid (unique)
├── phone
├── email
├── name
├── role (customer | shop_owner | super_admin)
├── preferred_language
├── created_at
└── updated_at

shop_users (mapping shop admins to shops)
├── id (UUID, PK)
├── shop_id (FK → shops)
├── user_id (FK → users)
├── role_in_shop (owner | manager)
└── created_at

categories
├── id (UUID, PK)
├── shop_id (FK → shops)
├── parent_id (FK → categories, nullable)
├── name
├── name_hi (Hindi)
├── name_kn (Kannada)
├── slug
├── image_url
├── sort_order
├── is_active
└── created_at

products
├── id (UUID, PK)
├── shop_id (FK → shops)
├── category_id (FK → categories)
├── name
├── name_hi
├── name_kn
├── slug
├── description
├── description_hi
├── description_kn
├── price
├── compare_price (original/MRP)
├── images (JSONB array)
├── stock
├── low_stock_threshold (default: 5)
├── sku
├── is_active
├── hide_when_out_of_stock (boolean, default: false)
├── attributes (JSONB: gift_wrap_price, bulk_discount, warranty_info, etc.)
├── created_at
└── updated_at

addresses
├── id (UUID, PK)
├── user_id (FK → users)
├── name
├── phone
├── address_line1
├── address_line2
├── city
├── state
├── pincode
├── is_default
└── created_at

orders
├── id (UUID, PK)
├── shop_id (FK → shops)
├── user_id (FK → users, nullable for guest)
├── order_number (unique per shop)
├── status (pending | confirmed | processing | ready | shipped | out_for_delivery | delivered | cancelled)
├── subtotal
├── discount
├── delivery_charge
├── total
├── payment_method (cod | pay_at_store | upi)
├── payment_status (pending | paid)
├── delivery_method (pickup | courier)
├── shipping_address (JSONB)
├── notes
├── guest_phone (for guest checkout)
├── guest_name
├── created_at
└── updated_at

order_items
├── id (UUID, PK)
├── order_id (FK → orders)
├── product_id (FK → products)
├── product_name (snapshot)
├── quantity
├── price (snapshot)
├── total
├── attributes (JSONB: gift_wrap, etc.)
└── created_at

payments (for tracking payment details, especially UPI)
├── id (UUID, PK)
├── order_id (FK → orders)
├── method (cod | pay_at_store | upi_qr)
├── status (pending | paid | failed | refunded)
├── amount
├── reference (UTR/transaction ID for UPI, nullable)
├── notes
└── created_at

carts (session-based, can be in Redis later)
├── id (UUID, PK)
├── shop_id (FK → shops)
├── user_id (FK → users, nullable)
├── session_id (for guests)
├── created_at
└── updated_at

cart_items
├── id (UUID, PK)
├── cart_id (FK → carts)
├── product_id (FK → products)
├── quantity
├── attributes (JSONB)
├── created_at
└── updated_at

wishlists
├── id (UUID, PK)
├── user_id (FK → users)
├── product_id (FK → products)
└── created_at

inquiries (for bulk orders)
├── id (UUID, PK)
├── shop_id (FK → shops)
├── name
├── phone
├── email
├── message
├── product_id (FK → products, nullable)
├── status (new | contacted | closed)
└── created_at
```

---

## Project Structure

```
ecommerce/
├── frontend/                      # Next.js App
│   ├── app/
│   │   ├── [shop]/               # Dynamic shop routes
│   │   │   ├── page.tsx          # Shop homepage
│   │   │   ├── category/[slug]/  # Category page
│   │   │   ├── product/[slug]/   # Product page
│   │   │   ├── cart/             # Cart page
│   │   │   ├── checkout/         # Checkout page
│   │   │   └── orders/           # Order history
│   │   ├── admin/                # Admin dashboard
│   │   │   ├── page.tsx          # Dashboard home
│   │   │   ├── products/         # Product management
│   │   │   ├── orders/           # Order management
│   │   │   ├── categories/       # Category management
│   │   │   ├── customers/        # Customer list
│   │   │   ├── inquiries/        # Bulk inquiries
│   │   │   └── settings/         # Shop settings
│   │   ├── auth/                 # Login/Register pages
│   │   ├── account/              # User account
│   │   └── layout.tsx
│   ├── components/
│   │   ├── ui/                   # Shadcn/UI components
│   │   ├── shop/                 # Shop-specific components
│   │   ├── admin/                # Admin components
│   │   └── common/               # Shared components
│   ├── lib/
│   │   ├── api.ts                # API client
│   │   ├── firebase.ts           # Firebase config
│   │   ├── i18n.ts               # Translations
│   │   └── utils.ts
│   ├── hooks/                    # Custom React hooks
│   ├── store/                    # Zustand state management
│   ├── public/
│   │   └── locales/              # Translation files
│   ├── tailwind.config.js
│   └── package.json
│
├── backend/                       # Go API
│   ├── cmd/
│   │   └── server/
│   │       └── main.go           # Entry point
│   ├── internal/
│   │   ├── config/               # App configuration
│   │   ├── database/             # DB connection, migrations
│   │   ├── handlers/             # HTTP handlers
│   │   │   ├── auth.go
│   │   │   ├── shops.go
│   │   │   ├── products.go
│   │   │   ├── categories.go
│   │   │   ├── orders.go
│   │   │   ├── cart.go
│   │   │   ├── users.go
│   │   │   └── admin.go
│   │   ├── middleware/           # Auth, CORS, logging
│   │   ├── models/               # Database models
│   │   ├── repository/           # Database queries
│   │   ├── services/             # Business logic
│   │   └── utils/                # Helpers
│   ├── migrations/               # SQL migrations
│   ├── go.mod
│   └── go.sum
│
├── docker-compose.yml            # Local PostgreSQL
├── .env.example
└── README.md
```

---

## MVP Scope (Must / Should / Could)

### MUST (Launch-Ready)

**Customer (Shopfront)**
- Shopfront URL per shop: `/<shop-slug>`
- Browse categories and product listing
- Search within a shop
- Product detail page: images, price, stock, policies
- Cart (shop-scoped)
- Checkout:
  - Pickup vs delivery selection
  - Address management for delivery
  - Delivery fee line item
  - COD + pay at store + UPI QR
- Order confirmation + order status page
- Shop-specific WhatsApp support link
- Policy pages: Terms, Privacy, Refund/Return

**Shop Admin**
- Secure login + role-based access (only their shop)
- Product management: create/edit products, upload images, set price/stock
- Inventory controls: stock + low-stock threshold + out-of-stock handling
- Orders: confirm → pack → shipped → out for delivery → delivered
- Payments: mark UPI orders as paid (store reference)
- Cancellations: allowed until before "shipped" status
- Shop settings: WhatsApp, pickup address/hours, serviceable areas, delivery fee rule, UPI QR

**Super Admin**
- Create/edit shops, shop slugs, shop settings
- Create/assign shop admins to shops
- Moderate: deactivate products/shops

### SHOULD (v1.1 / Soon After Launch)
- Wishlist
- Recently viewed products
- "Buy again" / Quick reorder
- Invoice/packing slip print/download
- Basic dashboards: today orders, pending fulfillment, low stock
- Gift wrapping option at checkout (paid/free per shop)
- Bulk order inquiry form
- i18n (English/Hindi/Kannada)

### COULD (Phase 2)
- CSV import/export for products
- Product variants (size/color/wattage)
- Advanced search (autosuggest, synonyms)
- Coupons/promotions
- Reviews/ratings
- Subscription/recurring orders
- Bulk quantity discounts
- SMS/Email notifications
- Multiple staff accounts per shop
- Custom domains for shops
- Full analytics/trends

---

## Order Status Flow

```
Customer places order
        ↓
    [PENDING]
        ↓
  Admin confirms
        ↓
   [CONFIRMED]
        ↓
   Admin packs
        ↓
   [PROCESSING]
        ↓
     [READY] (for pickup) OR [SHIPPED] (for delivery)
        ↓
[OUT_FOR_DELIVERY] (delivery only)
        ↓
   [DELIVERED]

Cancellation: Allowed until SHIPPED status
```

---

## API Endpoints

```
Auth:
POST   /api/auth/verify-token     # Verify Firebase token, create/get user

Shops (Public):
GET    /api/shops/:slug           # Get shop details
GET    /api/shops/:slug/categories
GET    /api/shops/:slug/products
GET    /api/shops/:slug/products/:productSlug

Cart:
GET    /api/shops/:slug/cart
POST   /api/shops/:slug/cart
PUT    /api/shops/:slug/cart/:itemId
DELETE /api/shops/:slug/cart/:itemId

Orders:
POST   /api/shops/:slug/orders
GET    /api/orders                # User's orders (all shops)
GET    /api/orders/:id
POST   /api/orders/:id/cancel     # Cancel order (if allowed)

User:
GET    /api/users/me
PUT    /api/users/me
GET    /api/users/me/addresses
POST   /api/users/me/addresses
PUT    /api/users/me/addresses/:id
DELETE /api/users/me/addresses/:id

Wishlist:
GET    /api/users/me/wishlist
POST   /api/users/me/wishlist
DELETE /api/users/me/wishlist/:productId

Inquiries:
POST   /api/shops/:slug/inquiries

Admin (Shop Owner):
GET    /api/admin/dashboard
GET    /api/admin/products
POST   /api/admin/products
PUT    /api/admin/products/:id
DELETE /api/admin/products/:id
GET    /api/admin/categories
POST   /api/admin/categories
PUT    /api/admin/categories/:id
DELETE /api/admin/categories/:id
GET    /api/admin/orders
PUT    /api/admin/orders/:id/status
PUT    /api/admin/orders/:id/payment  # Mark as paid (UPI)
GET    /api/admin/customers
GET    /api/admin/inquiries
PUT    /api/admin/inquiries/:id/status
GET    /api/admin/settings
PUT    /api/admin/settings
POST   /api/admin/upload-image

Super Admin:
GET    /api/super-admin/shops
POST   /api/super-admin/shops
PUT    /api/super-admin/shops/:id
GET    /api/super-admin/users
POST   /api/super-admin/users
PUT    /api/super-admin/shop-users    # Assign admin to shop
```

---

## Frontend Implementation Plan (Next.js)

> **Assigned to:** Claude
> **Stack:** Next.js 14+ (App Router), TypeScript, Tailwind CSS, Shadcn/UI, Zustand, Firebase Auth

### MVP Scope Alignment (from codex_plan.md)

- **Payments:** COD + Pay at Store only (online payments deferred to post-MVP)
- **Delivery orders:** COD only (pickup allows Pay at Store)
- **Variants:** No variant system - list as separate products/SKUs
- **Customization:** Order notes field + WhatsApp follow-up (no structured fields)
- **Language:** English only (i18n deferred to post-MVP)
- **Returns:** Category-based policy text, handled manually via WhatsApp

---

### Phase F1: Project Setup & Foundation

**Goal:** Establish project structure, tooling, and core utilities

- [ ] **Initialize Next.js 14+ Project**
  - `npx create-next-app@latest frontend --typescript --tailwind --app --src-dir`
  - Configure `tsconfig.json` with strict mode
  - Setup path aliases (`@/components`, `@/lib`, etc.)

- [ ] **Tailwind CSS Configuration**
  - Custom color palette (primary, secondary, accent)
  - Typography plugin for product descriptions
  - Container and spacing defaults

- [ ] **Shadcn/UI Setup**
  - `npx shadcn-ui@latest init`
  - Install core components: Button, Card, Input, Select, Dialog, Sheet, Toast, Skeleton
  - Configure theme (light mode only for MVP)

- [ ] **Project Structure**
  ```
  frontend/
  ├── app/
  │   ├── [shop]/              # Dynamic shop routes
  │   ├── admin/               # Admin dashboard
  │   ├── auth/                # Authentication pages
  │   ├── account/             # User account pages
  │   ├── layout.tsx           # Root layout
  │   └── page.tsx             # Landing (optional)
  ├── components/
  │   ├── ui/                  # Shadcn components
  │   ├── shop/                # Storefront components
  │   ├── admin/               # Admin components
  │   └── common/              # Shared components
  ├── lib/
  │   ├── api.ts               # API client
  │   ├── firebase.ts          # Firebase config
  │   ├── utils.ts             # Utility functions
  │   └── constants.ts         # App constants
  ├── hooks/
  │   ├── useCart.ts
  │   ├── useAuth.ts
  │   └── useShop.ts
  ├── store/
  │   ├── cartStore.ts         # Zustand cart state
  │   ├── authStore.ts         # Auth state
  │   └── shopStore.ts         # Current shop context
  ├── types/
  │   └── index.ts             # TypeScript interfaces
  └── public/
      └── images/              # Static assets
  ```

- [ ] **Firebase Configuration** (`lib/firebase.ts`)
  - Initialize Firebase app
  - Setup Auth with Phone and Google providers
  - Export auth instance and helper functions

- [ ] **API Client** (`lib/api.ts`)
  - Base fetch wrapper with error handling
  - Auth token injection for protected routes
  - Mock data fallback for development
  - Type-safe request/response handling

- [ ] **Zustand Stores**
  - `cartStore`: items, addItem, removeItem, updateQuantity, clearCart, shopSlug
  - `authStore`: user, isLoading, login, logout, isAuthenticated
  - `shopStore`: currentShop, setShop, isLoading

- [ ] **Environment Variables** (`.env.local.example`)
  ```
  NEXT_PUBLIC_API_URL=http://localhost:8080/api
  NEXT_PUBLIC_FIREBASE_API_KEY=
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
  NEXT_PUBLIC_FIREBASE_PROJECT_ID=
  NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=
  ```

- [ ] **Common Components**
  - `Header`: Logo, search, cart icon, auth button
  - `Footer`: Links, WhatsApp, copyright
  - `LoadingSpinner`: Centered spinner
  - `ErrorBoundary`: Graceful error display
  - `EmptyState`: Reusable empty state with icon/message

---

### Phase F2: Customer Storefront Pages

**Goal:** Build the customer-facing shop experience

- [ ] **Shop Layout** (`/[shop]/layout.tsx`)
  - Fetch shop data by slug (or 404)
  - Set shop context in Zustand
  - Shop-specific header with logo/name
  - WhatsApp floating button (shop's number)
  - Footer with shop contact info

- [ ] **Shop Homepage** (`/[shop]/page.tsx`)
  - **Hero Section**: Shop banner/description
  - **Category Grid**: 4-6 featured categories with images
  - **Featured Products**: 8-12 products grid
  - **Shop Info Card**: Address, hours, contact
  - **SEO**: Dynamic meta tags (shop name, description)

- [ ] **Category Page** (`/[shop]/category/[slug]/page.tsx`)
  - Category header (name, image, description)
  - **Product Grid**: Responsive 2-4 columns
  - **Filters** (sidebar on desktop, sheet on mobile):
    - Price range (min/max inputs)
    - In stock only toggle
  - **Sort Dropdown**: Price low→high, high→low, Newest
  - **Pagination**: Load more button or numbered pages
  - Breadcrumb navigation

- [ ] **Product Detail Page** (`/[shop]/product/[slug]/page.tsx`)
  - **Image Gallery**: Main image + thumbnails, zoom on hover
  - **Product Info**:
    - Name, price, compare price (with discount badge)
    - Stock status (In Stock / Low Stock / Out of Stock)
    - Short description
  - **Add to Cart**:
    - Quantity selector (1-10, respect stock limit)
    - Add to Cart button (disabled if out of stock)
    - Add to Wishlist button (heart icon)
  - **Product Details**: Full description, specifications
  - **Policies Section**:
    - Return/refund policy (category-based text)
    - Warranty info (if applicable)
  - **Order Notes**: Text area for customization requests
  - **Related Products**: 4 products from same category
  - **WhatsApp Inquiry**: "Ask about this product" button

- [ ] **Cart Page** (`/[shop]/cart/page.tsx`)
  - **Cart Items List**:
    - Product image, name, price
    - Quantity controls (+/- buttons)
    - Remove button (trash icon)
    - Line total
  - **Cart Summary**:
    - Subtotal
    - Delivery fee placeholder ("Calculated at checkout")
    - Estimated total
  - **Empty Cart State**: Illustration + "Continue Shopping" button
  - **Proceed to Checkout** button
  - Persist cart in localStorage (shop-scoped)

- [ ] **Checkout Page** (`/[shop]/checkout/page.tsx`)
  - **Step 1: Delivery Method**
    - Pickup: Show shop address, pickup hours
    - Delivery: Show serviceable pincode check
  - **Step 2: Customer Info** (guest checkout)
    - Name, Phone (required)
    - Email (optional)
    - "Login for faster checkout" prompt
  - **Step 3: Delivery Address** (if delivery selected)
    - Saved addresses (if logged in)
    - Add new address form
    - Pincode validation against shop's serviceable areas
  - **Step 4: Payment Method**
    - **Pickup**: COD or Pay at Store options
    - **Delivery**: COD only (MVP)
  - **Step 5: Order Notes** (optional text area)
  - **Order Summary**: Items, subtotal, delivery fee, total
  - **Place Order** button
  - Form validation with error messages

- [ ] **Order Confirmation** (`/[shop]/orders/[id]/page.tsx`)
  - Success message with checkmark
  - Order number (prominently displayed)
  - Order details summary
  - Expected delivery/pickup info
  - WhatsApp share button
  - "Track Order" / "Continue Shopping" buttons

- [ ] **Order Tracking** (`/[shop]/orders/page.tsx`)
  - **For logged-in users**: List of orders from this shop
  - **Order Status Timeline**:
    - Pending → Confirmed → Processing → Ready/Shipped → Delivered
  - Order details (items, totals, address)
  - Cancel button (if status allows)

- [ ] **Search Functionality**
  - Search input in header (with debounce)
  - Search results page (`/[shop]/search?q=query`)
  - Product cards with name, price, image
  - "No results" state with suggestions

- [ ] **Static Pages**
  - `/[shop]/policies/terms` - Terms of Service
  - `/[shop]/policies/privacy` - Privacy Policy
  - `/[shop]/policies/refund` - Refund/Return Policy
  - `/[shop]/contact` - Contact page with WhatsApp link

---

### Phase F3: Authentication & User Account

**Goal:** Enable user accounts for saved addresses and order history

- [ ] **Firebase Auth Integration**
  - Phone OTP authentication flow
  - Google Sign-in integration
  - Auth state persistence
  - Token refresh handling

- [ ] **Auth Context** (`contexts/AuthContext.tsx` or Zustand)
  - `user`: Current Firebase user + backend user data
  - `isLoading`: Auth state loading
  - `isAuthenticated`: Boolean helper
  - `login()`, `logout()` methods
  - Sync with backend on auth state change

- [ ] **Login Page** (`/auth/login/page.tsx`)
  - **Phone OTP Flow**:
    - Phone number input with country code (+91)
    - Send OTP button
    - OTP input (6 digits)
    - Verify button
  - **Google Sign-in**: One-click button
  - Redirect to previous page after login
  - "Continue as Guest" link

- [ ] **Auth Modal** (for inline login prompts)
  - Same functionality as login page
  - Used when user tries to access protected features
  - Dismissible with "Continue as Guest" option

- [ ] **User Profile** (`/account/page.tsx`)
  - Display: Name, Phone, Email
  - Edit profile form
  - Change phone number (with re-verification)
  - Logout button

- [ ] **Address Management** (`/account/addresses/page.tsx`)
  - List saved addresses
  - Add new address form:
    - Name, Phone
    - Address Line 1, Line 2
    - City, State, Pincode
  - Edit/Delete existing addresses
  - Set default address

- [ ] **Order History** (`/account/orders/page.tsx`)
  - List all orders (across all shops)
  - Filter by shop
  - Order cards with: date, shop, total, status
  - Click to view order details

- [ ] **Wishlist** (`/account/wishlist/page.tsx`)
  - Grid of wishlisted products
  - Remove from wishlist button
  - Add to cart button
  - "Product no longer available" state
  - Link to product detail page

---

### Phase F4: Admin Dashboard

**Goal:** Enable shop admins to manage products, orders, and settings

- [ ] **Admin Auth Gate**
  - Redirect to login if not authenticated
  - Check user role (shop_admin or super_admin)
  - 403 page for unauthorized access

- [ ] **Admin Layout** (`/admin/layout.tsx`)
  - **Sidebar Navigation**:
    - Dashboard (home icon)
    - Products (package icon)
    - Categories (folder icon)
    - Orders (shopping-bag icon)
    - Customers (users icon)
    - Inquiries (message icon)
    - Settings (gear icon)
  - **Header**:
    - Shop name/selector (super admin can switch shops)
    - Admin user menu (profile, logout)
  - Collapsible sidebar on mobile

- [ ] **Dashboard Home** (`/admin/page.tsx`)
  - **Stats Cards**:
    - Today's orders count
    - Pending orders count
    - This week's revenue (optional)
  - **Low Stock Alerts**: Products below threshold
  - **Recent Orders**: Last 5-10 orders with quick actions
  - **Quick Actions**: Add product, view orders

- [ ] **Product Management** (`/admin/products/page.tsx`)
  - **Products Table**:
    - Columns: Image, Name, Category, Price, Stock, Status, Actions
    - Search by name/SKU
    - Filter by category, status (active/inactive)
    - Pagination
  - **Add Product** (`/admin/products/new/page.tsx`):
    - Name, Description
    - Category dropdown
    - Price, Compare Price (MRP)
    - Stock quantity, Low stock threshold
    - SKU (optional)
    - Images upload (drag-drop, reorder)
    - Attributes (key-value pairs for specs)
    - Active/Inactive toggle
    - Hide when out of stock toggle
  - **Edit Product** (`/admin/products/[id]/page.tsx`)
  - **Delete Product**: Confirmation dialog, soft delete
  - **Bulk Actions**: Activate/Deactivate selected

- [ ] **Category Management** (`/admin/categories/page.tsx`)
  - **Categories Table/List**:
    - Name, Image, Product count, Sort order, Status
  - **Add Category**: Name, Slug, Image, Parent (for hierarchy), Sort order
  - **Edit Category**
  - **Delete Category**: Check for products first
  - Drag-drop reorder (optional)

- [ ] **Order Management** (`/admin/orders/page.tsx`)
  - **Orders Table**:
    - Order #, Customer, Items count, Total, Payment, Status, Date
    - Search by order # or customer phone
    - Filter by status, payment method, date range
  - **Order Detail** (`/admin/orders/[id]/page.tsx`):
    - Customer info (name, phone, address)
    - Order items with quantities and prices
    - Payment method and status
    - Delivery method
    - Order notes
  - **Status Workflow Actions**:
    - Confirm Order (pending → confirmed)
    - Mark as Packed (confirmed → processing)
    - Mark as Ready for Pickup / Shipped (processing → ready/shipped)
    - Mark as Out for Delivery (shipped → out_for_delivery)
    - Mark as Delivered (→ delivered)
  - **Mark COD as Collected** (optional action)
  - **Cancel Order**: With reason, only if status allows

- [ ] **Customer List** (`/admin/customers/page.tsx`)
  - Table: Name, Phone, Email, Orders count, Last order date
  - Search by name/phone
  - Click to view customer's orders

- [ ] **Inquiry Management** (`/admin/inquiries/page.tsx`)
  - Table: Name, Phone, Product (if linked), Message, Status, Date
  - Status: New → Contacted → Closed
  - Click to view full message
  - Quick action: Open WhatsApp chat

- [ ] **Shop Settings** (`/admin/settings/page.tsx`)
  - **Shop Info Tab**:
    - Shop name, Description
    - Logo upload
    - Banner image (optional)
  - **Contact Tab**:
    - Phone, Email
    - WhatsApp number (with country code)
    - Address
  - **Delivery Tab**:
    - Serviceable pincodes (comma-separated or multi-select)
    - Delivery enabled toggle
    - Delivery fee rules:
      - Free delivery
      - Flat fee (₹X)
      - Free above threshold (free above ₹Y, else ₹X)
  - **Pickup Tab**:
    - Pickup enabled toggle
    - Pickup address
    - Pickup hours (text field)
  - **Policies Tab** (optional):
    - Return policy text
    - Warranty info text

---

### Phase F5: Polish & Deployment (Post-MVP Sprint)

**Goal:** Performance optimization, SEO, and production readiness

- [ ] **Performance**
  - Image optimization (next/image, Cloudinary transforms)
  - Code splitting (dynamic imports for admin)
  - Lazy loading for product images
  - API response caching where appropriate

- [ ] **SEO Basics**
  - Dynamic meta tags (title, description) per page
  - Open Graph tags for social sharing
  - Sitemap generation
  - robots.txt

- [ ] **Mobile Responsiveness QA**
  - Test on common viewports (375px, 414px, 768px)
  - Touch-friendly buttons and inputs
  - Bottom navigation consideration

- [ ] **Error Handling**
  - Global error boundary
  - API error toasts
  - 404 pages (shop not found, product not found)
  - Offline state handling

- [ ] **Deployment**
  - Vercel deployment configuration
  - Environment variables setup
  - Domain configuration

---

## Backend Implementation Plan (Go)

> **Assigned to:** Other LLM Agent
> **Stack:** Go (Golang), Gin framework, PostgreSQL, Firebase Admin SDK, Cloudinary

### Phase B1: Project Setup & Database

- [ ] Initialize Go project with Go modules
- [ ] Setup Gin framework with middleware
- [ ] Create project structure:
  ```
  backend/
  ├── cmd/server/main.go       # Entry point
  ├── internal/
  │   ├── config/              # App configuration
  │   ├── database/            # DB connection
  │   ├── handlers/            # HTTP handlers
  │   ├── middleware/          # Auth, CORS, logging
  │   ├── models/              # Database models
  │   ├── repository/          # Database queries
  │   ├── services/            # Business logic
  │   └── utils/               # Helpers
  └── migrations/              # SQL migrations
  ```
- [ ] Setup PostgreSQL connection with connection pooling
- [ ] Create all database migrations:
  - `001_create_users.sql`
  - `002_create_shops.sql`
  - `003_create_shop_users.sql`
  - `004_create_categories.sql`
  - `005_create_products.sql`
  - `006_create_addresses.sql`
  - `007_create_carts.sql`
  - `008_create_orders.sql`
  - `009_create_payments.sql`
  - `010_create_wishlists.sql`
  - `011_create_inquiries.sql`
- [ ] Setup Docker Compose for local development (PostgreSQL)
- [ ] Configure environment variables handling
- [ ] Setup logging and error handling utilities

### Phase B2: Core APIs

- [ ] **Auth Middleware**
  - Firebase Admin SDK integration
  - Token verification middleware
  - Extract user from token
  - Role-based access control middleware
- [ ] **Health Check Endpoint**
  - `GET /api/health` - Basic health check
- [ ] **Shop APIs (Public)**
  - `GET /api/shops/:slug` - Get shop details
  - `GET /api/shops/:slug/categories` - Get shop categories
  - `GET /api/shops/:slug/products` - Get shop products (with pagination, filters)
- [ ] **Product APIs (Public)**
  - `GET /api/shops/:slug/products/:productSlug` - Get product detail
  - `GET /api/shops/:slug/products/search?q=` - Search products
- [ ] **Category APIs (Public)**
  - `GET /api/shops/:slug/categories` - Get categories list
  - `GET /api/shops/:slug/categories/:slug` - Get category with products

### Phase B3: Customer APIs

- [ ] **Cart APIs** (session-based for guests, user-based for authenticated)
  - `GET /api/shops/:slug/cart` - Get cart
  - `POST /api/shops/:slug/cart` - Add item to cart
  - `PUT /api/shops/:slug/cart/:itemId` - Update cart item quantity
  - `DELETE /api/shops/:slug/cart/:itemId` - Remove cart item
  - `DELETE /api/shops/:slug/cart` - Clear cart
- [ ] **Order APIs**
  - `POST /api/shops/:slug/orders` - Create order (supports guest checkout)
  - `GET /api/orders` - Get user's orders (all shops)
  - `GET /api/orders/:id` - Get order detail
  - `POST /api/orders/:id/cancel` - Cancel order (with status validation)
- [ ] **User APIs**
  - `POST /api/auth/verify-token` - Verify Firebase token, create/get user
  - `GET /api/users/me` - Get current user profile
  - `PUT /api/users/me` - Update user profile
- [ ] **Address APIs**
  - `GET /api/users/me/addresses` - Get user addresses
  - `POST /api/users/me/addresses` - Add address
  - `PUT /api/users/me/addresses/:id` - Update address
  - `DELETE /api/users/me/addresses/:id` - Delete address
- [ ] **Wishlist APIs**
  - `GET /api/users/me/wishlist` - Get wishlist
  - `POST /api/users/me/wishlist` - Add to wishlist
  - `DELETE /api/users/me/wishlist/:productId` - Remove from wishlist
- [ ] **Inquiry APIs**
  - `POST /api/shops/:slug/inquiries` - Submit inquiry (bulk order, question)

### Phase B4: Admin APIs

- [ ] **Dashboard Stats API**
  - `GET /api/admin/dashboard` - Get dashboard stats (orders today, pending, low stock count)
- [ ] **Admin Product CRUD**
  - `GET /api/admin/products` - List products (paginated, filterable)
  - `POST /api/admin/products` - Create product
  - `PUT /api/admin/products/:id` - Update product
  - `DELETE /api/admin/products/:id` - Delete product (soft delete)
- [ ] **Admin Category CRUD**
  - `GET /api/admin/categories` - List categories
  - `POST /api/admin/categories` - Create category
  - `PUT /api/admin/categories/:id` - Update category
  - `DELETE /api/admin/categories/:id` - Delete category
- [ ] **Admin Order Management**
  - `GET /api/admin/orders` - List orders (filterable by status)
  - `GET /api/admin/orders/:id` - Get order detail
  - `PUT /api/admin/orders/:id/status` - Update order status
  - `PUT /api/admin/orders/:id/payment` - Mark COD as collected (optional)
- [ ] **Admin Customer List**
  - `GET /api/admin/customers` - List customers (who ordered from this shop)
  - `GET /api/admin/customers/:id/orders` - Get customer's orders
- [ ] **Admin Inquiry Management**
  - `GET /api/admin/inquiries` - List inquiries
  - `PUT /api/admin/inquiries/:id/status` - Update inquiry status
- [ ] **Shop Settings API**
  - `GET /api/admin/settings` - Get shop settings
  - `PUT /api/admin/settings` - Update shop settings
- [ ] **Image Upload API**
  - `POST /api/admin/upload-image` - Upload image to Cloudinary
- [ ] **Super Admin APIs**
  - `GET /api/super-admin/shops` - List all shops
  - `POST /api/super-admin/shops` - Create shop
  - `PUT /api/super-admin/shops/:id` - Update shop
  - `GET /api/super-admin/users` - List all users
  - `POST /api/super-admin/users` - Create user
  - `PUT /api/super-admin/shop-users` - Assign/remove admin from shop

---

## API Contract Reference

> Key request/response formats for frontend-backend coordination

### Common Response Format

```json
{
  "success": true,
  "data": { ... },
  "error": null
}

// Error response
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input",
    "details": { "field": "error message" }
  }
}
```

### Key Endpoints

#### GET /api/shops/:slug
```json
// Response
{
  "id": "uuid",
  "name": "Shop Name",
  "slug": "shop-name",
  "logo_url": "https://...",
  "description": "...",
  "contact_phone": "+91...",
  "whatsapp_number": "+91...",
  "address": "...",
  "city": "Bangalore",
  "is_active": true,
  "settings": {
    "delivery_fee_rule": { "type": "flat", "amount": 50 },
    "serviceable_pincodes": ["560001", "560002"],
    "pickup_hours": "9 AM - 6 PM",
    "pickup_enabled": true,
    "delivery_enabled": true
  }
}
```

#### GET /api/shops/:slug/products
```json
// Query params: ?category=slug&page=1&limit=20&sort=price_asc&search=query
// Response
{
  "products": [
    {
      "id": "uuid",
      "name": "Product Name",
      "slug": "product-slug",
      "price": 999,
      "compare_price": 1299,
      "images": ["https://..."],
      "stock": 10,
      "is_active": true,
      "category": { "id": "uuid", "name": "Category", "slug": "category-slug" }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 150,
    "total_pages": 8
  }
}
```

#### POST /api/shops/:slug/orders
```json
// Request
{
  "delivery_method": "delivery", // or "pickup"
  "payment_method": "cod", // "cod" for delivery, "cod" or "pay_at_store" for pickup
  "shipping_address": {
    "name": "John",
    "phone": "+91...",
    "address_line1": "...",
    "city": "Bangalore",
    "pincode": "560001"
  },
  "notes": "Please call before delivery", // for customization requests
  "guest_name": "John", // for guest checkout
  "guest_phone": "+91..." // for guest checkout
}

// Response
{
  "id": "uuid",
  "order_number": "ORD-001",
  "status": "pending",
  "total": 1049,
  "payment_method": "cod",
  "created_at": "2024-01-15T10:30:00Z"
}
```

#### PUT /api/admin/orders/:id/status
```json
// Request
{
  "status": "confirmed" // pending → confirmed → processing → ready/shipped → out_for_delivery → delivered
}

// Response
{
  "id": "uuid",
  "status": "confirmed",
  "updated_at": "2024-01-15T11:00:00Z"
}
```

---

## Non-Functional Requirements

### Performance
- Mobile-first UX (most customers will be mobile)
- Fast pages (optimize images, lazy-load)
- Image optimization via Cloudinary

### SEO
- Friendly URLs
- Meta tags per page
- Sitemap generation

### Security
- Strong auth for admin (Firebase)
- Role-based access (shop admins cannot see other shops)
- Input validation and sanitization
- HTTPS only

### Reliability
- Clear error messages
- Order/payment state consistency (no "lost orders")
- Database transactions for critical operations

### Accessibility
- Proper form labels
- Keyboard navigation
- Sufficient color contrast

---

## Verification & Testing

### Frontend Verification Checklist

#### Phase F1: Setup Verification
- [ ] `npm run dev` starts without errors
- [ ] Tailwind CSS styles are working
- [ ] Shadcn/UI components render correctly
- [ ] Firebase config initializes without errors
- [ ] Mock API client returns test data
- [ ] Zustand store updates correctly

#### Phase F2: Storefront Verification
- [ ] Shop homepage loads at `/[shop]`
- [ ] Category page shows filtered products
- [ ] Product detail page shows all info (images, price, stock)
- [ ] Add to cart works and updates cart count
- [ ] Cart page shows items with correct totals
- [ ] Checkout flow works (address, payment selection)
- [ ] Order confirmation displays order number
- [ ] Search returns relevant results
- [ ] Guest checkout works without login

#### Phase F3: Auth & Account Verification
- [ ] Phone OTP login flow works
- [ ] Google sign-in works
- [ ] Auth state persists across page refresh
- [ ] User profile displays correctly
- [ ] Address add/edit/delete works
- [ ] Order history shows past orders
- [ ] Wishlist add/remove works

#### Phase F4: Admin Verification
- [ ] Admin sidebar navigation works
- [ ] Dashboard shows stats and alerts
- [ ] Product CRUD operations work
- [ ] Image upload to Cloudinary works
- [ ] Category CRUD operations work
- [ ] Order status workflow works (Confirm → Processing → Ready/Shipped → Delivered)
- [ ] Mark COD as collected works (optional)
- [ ] Shop settings save correctly
- [ ] Mobile responsive layout works

#### Frontend Technical Tests
- [ ] `npm run build` completes without errors
- [ ] `npm run lint` passes
- [ ] Test on mobile viewport (Chrome DevTools)
- [ ] Test with mock API (all pages load)
- [ ] Test Firebase auth flow (real Firebase)
- [ ] Test guest checkout flow end-to-end

---

### Backend Verification Checklist

#### Phase B1: Setup Verification
- [ ] `go build ./...` compiles without errors
- [ ] `docker-compose up` starts PostgreSQL
- [ ] Database migrations run successfully
- [ ] `go run cmd/server/main.go` starts server
- [ ] `GET /api/health` returns 200 OK

#### Phase B2: Core APIs Verification
- [ ] `GET /api/shops/:slug` returns shop data
- [ ] `GET /api/shops/:slug/categories` returns categories
- [ ] `GET /api/shops/:slug/products` returns paginated products
- [ ] `GET /api/shops/:slug/products/:slug` returns product detail
- [ ] Search endpoint returns filtered results
- [ ] Firebase token verification works

#### Phase B3: Customer APIs Verification
- [ ] Cart CRUD operations work (add, update, remove)
- [ ] Guest cart works with session ID
- [ ] Order creation works (delivery + pickup)
- [ ] Guest checkout works
- [ ] Order retrieval works
- [ ] Order cancellation works (respects status rules)
- [ ] User profile CRUD works
- [ ] Address CRUD works
- [ ] Wishlist CRUD works
- [ ] Inquiry submission works

#### Phase B4: Admin APIs Verification
- [ ] Dashboard stats return correct counts
- [ ] Admin can only access their own shop data
- [ ] Product CRUD works with validation
- [ ] Category CRUD works
- [ ] Order status update follows valid transitions
- [ ] Mark COD as collected updates payment status (optional)
- [ ] Image upload returns Cloudinary URL
- [ ] Shop settings update works (pincodes, delivery rules, pickup hours)
- [ ] Super admin can access all shops

#### Backend Technical Tests
- [ ] `go test ./...` passes all tests
- [ ] Test with Postman/curl (all endpoints)
- [ ] Test role-based access (shop admin can't access other shops)
- [ ] Test Firebase auth with real tokens
- [ ] Test database transactions (order creation)
- [ ] Test input validation (invalid data rejected)
- [ ] Test error responses (proper error codes)

---

### Integration Tests (Both Teams)

#### Shop Owner Flow
1. Login as shop admin
2. Add categories → Add products with images
3. Set stock levels and low-stock thresholds
4. Configure shop settings (WhatsApp, serviceable pincodes, delivery rules, pickup hours)
5. Receive test order → Update status through workflow
6. Mark order as delivered

#### Customer Flow
1. Visit `yoursite.com/shop-name`
2. Browse products, filter by category
3. Add to cart, proceed to checkout
4. Login via phone OTP or Google (or continue as guest)
5. Select delivery method (pickup or delivery), enter address
6. Choose payment method:
   - **Pickup**: COD or Pay at Store
   - **Delivery**: COD only (MVP)
7. Add order notes for customization requests
8. Place order → See confirmation with order number
9. Track order status via WhatsApp or order page

---

## Files to Create/Modify

### Frontend (Critical)
```
frontend/
├── app/[shop]/page.tsx
├── app/[shop]/category/[slug]/page.tsx
├── app/[shop]/product/[slug]/page.tsx
├── app/[shop]/cart/page.tsx
├── app/[shop]/checkout/page.tsx
├── app/[shop]/orders/page.tsx
├── app/admin/page.tsx
├── app/admin/products/page.tsx
├── app/admin/orders/page.tsx
├── app/admin/categories/page.tsx
├── app/admin/settings/page.tsx
├── lib/firebase.ts
├── lib/api.ts
└── components/ui/* (Shadcn components)
```

### Backend (Critical)
```
backend/
├── cmd/server/main.go
├── internal/config/config.go
├── internal/database/database.go
├── internal/middleware/auth.go
├── internal/middleware/cors.go
├── internal/handlers/auth.go
├── internal/handlers/shops.go
├── internal/handlers/products.go
├── internal/handlers/categories.go
├── internal/handlers/cart.go
├── internal/handlers/orders.go
├── internal/handlers/users.go
├── internal/handlers/admin.go
├── internal/models/*.go
├── internal/repository/*.go
└── migrations/*.sql
```

---

## Key Risks & MVP Shortcuts

### Risks
- Live delivery pricing may not be possible without official Porter/Rapido APIs → use manual/estimated fees
- COD cancellations/no-shows → mitigate with WhatsApp confirmation + clear cancellation cutoffs
- Product data quality (images/specs) impacts trust → enforce minimum photo requirements in admin

### MVP Shortcuts (Safe)
- WhatsApp notifications as "click-to-WhatsApp" links first; automate later with WhatsApp Business API
- Delivery booking tracked manually (provider + booking ref); integrate providers in v2
- Coupons/reviews out of MVP
- Product variants out of MVP (can add later)

---

## Notes

- **No payment gateway integration** - UPI payments via shop's own QR code with manual confirmation
- **No SMS integration in Phase 1** - Order confirmation shown on screen + WhatsApp
- **Local delivery only** - No pan-India shipping complexity
- **Shop isolation** - No marketplace/discovery features (each shop is standalone)
- **No product approval workflow** - Shop admins manage their own products (super admin can moderate if needed)
