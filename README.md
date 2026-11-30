# Hackathon Snack Ordering & Delivery System

A production-ready, minimal, fast, and real-time snack delivery system built for college hackathons.

- **Participant App** (`hackathon-participant` - Port `5173`): Mobile-first, team ID persistence, live stock browsing, cart, checkout with cash/UPI, live order tracking, and order history linked to Team ID.
- **Staff Admin App** (`hackathon-staff` - Port `5174`): Dedicated Admin management portal for organizers. Live analytics, 1-click stock toggling, order oversight, audit history, and staff account management.
- **Dedicated Volunteer App** (`hackathon-volunteer` - Port `5175`): Standalone delivery runner app with volunteer sign-in and physical table **Team ID Handover Verification** before unlocking the "Swipe to Deliver" slider.
- **Supabase Backend**: Single source of truth. PostgreSQL schema, Row Level Security (RLS), atomic RPC order placement with database-level concurrency locks, and Realtime publications.

---

## 1. Project Structure

```
INNOVATE 6.0 order webapp/
├── hackathon-participant/            # APP 1: Participant Portal (http://localhost:5173)
│   ├── src/
│   │   ├── components/               # Cart, OrderStatus, ProductCard, QuantityStepper, Header, Loading, ErrorMessage
│   │   ├── context/AppContext.jsx    # Session, Cart & Product availability provider
│   │   ├── hooks/                    # useProducts (Realtime sync), useOrderRealtime
│   │   ├── lib/                      # Supabase client, formatters, session persistence
│   │   ├── pages/                    # Entry, Products, Cart, Checkout, Order, History
│   │   ├── services/                 # orderService, productService
│   │   ├── App.jsx & main.jsx
│   │   └── styles.css
│   ├── package.json
│   └── vite.config.js
│
├── hackathon-staff/                  # APP 2: Staff Admin Portal (http://localhost:5174)
│   ├── src/
│   │   ├── components/               # OrdersTable, ProductForm, ProductToggle, StatsCard, StatusBadge, ErrorBoundary
│   │   ├── hooks/                    # useRealtimeOrders, useRealtimeProducts, useRealtimeQuery
│   │   ├── lib/                      # Supabase client, Auth state
│   │   ├── pages/
│   │   │   ├── admin/                # Dashboard, Orders, Products, History, Staff
│   │   │   └── Login.jsx             # Admin authentication (admin@innovate.com)
│   │   ├── services/                 # orderService, productService, staffService
│   │   ├── App.jsx & main.jsx
│   │   └── styles.css
│   ├── package.json
│   └── vite.config.js
│
├── hackathon-volunteer/              # APP 3: Dedicated Volunteer Runner App (http://localhost:5175)
│   ├── src/
│   │   ├── components/               # DeliverySlider, OrderCard with Team ID check, VolunteerLogin
│   │   ├── hooks/                    # useRealtimeOrders
│   │   ├── lib/                      # Supabase client, volunteer session & auth
│   │   ├── pages/                    # PendingOrders (table cards & verification), DeliveredOrders
│   │   ├── services/                 # orderService
│   │   ├── App.jsx & main.jsx
│   │   └── styles.css
│   ├── package.json
│   └── vite.config.js
│
├── supabase/
│   ├── migrations/
│   │   ├── 0001_init.sql             # Complete PostgreSQL schema, constraints, RLS, RPC & Realtime
│   │   └── 0002_admin_tools.sql      # Admin staff management, server-side team-ID check, image storage bucket
│   └── seed_products.sql             # Initial snack menu setup (optional)
│
└── tools/
    └── db-check/                     # Automated SQL schema testing suite
```

---

## 2. Supabase Setup & SQL Schema

### Step 1: Run Migration
1. Go to your [Supabase Dashboard](https://supabase.com/dashboard) -> Select your project -> **SQL Editor**.
2. Open `supabase/migrations/0001_init.sql`.
3. Paste the entire content into the SQL Editor and click **Run**.
4. Repeat with `supabase/migrations/0002_admin_tools.sql` (admin staff management, server-side team-ID verification on delivery, and the `product-images` storage bucket).

This sets up:
- `products`: Product catalog with `available` flag and constraints.
- `staff_profiles`: Stores staff roles (`admin` or `volunteer`).
- `orders`: Order records with `order_number`, `table_number`, `client_request_id` (for idempotency), and delivery audit fields.
- `order_items`: Snapshots item price and name at order time.
- Atomic RPC functions:
  - `create_order(...)`: Server-side price calculation, `FOR SHARE` locks on product rows to avoid race conditions when stock is toggled off, and idempotency protection against double taps.
  - `mark_order_delivered(...)`: Transitions pending orders to delivered with volunteer identity and timestamps.
  - `get_dashboard_stats()`: Single aggregate query for live counts and revenue.
- Realtime publication `supabase_realtime` added for `orders` and `products`.

### Step 2 (Optional): Seed Initial Menu
To populate standard hackathon snacks, run `supabase/seed_products.sql` in the SQL Editor.

---

## 3. How to Create Admin and Volunteer Accounts

### From the admin webapp (recommended)
Sign in as an admin, open the **Staff** page (`/admin/staff`), and use **+ Add staff** to create a volunteer or admin account with an email (their login ID) and a password. You can also remove accounts there. This calls the `admin_create_staff_user` RPC from `0002_admin_tools.sql`, which is guarded so only admins can use it.

### Creating the First Admin (SQL Editor)
```sql
select public.create_staff_user(
  'admin@hackathon.com',
  'AdminSecurePass123!',
  'Main Admin',
  'admin'
);
```

### Creating Volunteers
```sql
select public.create_staff_user(
  'volunteer1@hackathon.com',
  'VolunteerPass123!',
  'Alex Volunteer',
  'volunteer'
);

select public.create_staff_user(
  'volunteer2@hackathon.com',
  'VolunteerPass123!',
  'Sam Volunteer',
  'volunteer'
);
```

*(Note: These functions hash the password using `pgcrypto`, create the user in `auth.users`, and attach the correct role in `staff_profiles`).*

---

## 4. Environment Variables

Both apps require your Supabase URL and public Anonymous Key.

Create `.env` in `hackathon-participant/`:
```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

Create `.env` in `hackathon-staff/`:
```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

---

## 5. Running the Apps Locally

### Run Participant App
```powershell
cd hackathon-participant
npm install
npm run dev
```
Open [http://localhost:5173](http://localhost:5173).

### Run Staff App
```powershell
cd hackathon-staff
npm install
npm run dev
```
Open [http://localhost:5174](http://localhost:5174) and log in with your admin or volunteer credentials.

---

## 6. Deployment Guide

Deploy the two apps as separate projects or separate domains on Vercel, Netlify, or Cloudflare Pages:

- **Participant App**:
  - Root directory: `hackathon-participant`
  - Build command: `npm run build`
  - Output directory: `dist`
  - Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  - Map to custom domain, e.g.: `participant.hackathon.com`

- **Staff App**:
  - Root directory: `hackathon-staff`
  - Build command: `npm run build`
  - Output directory: `dist`
  - Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  - Map to custom domain, e.g.: `staff.hackathon.com`

---

## 7. Complete Verification & Testing Checklist

- [x] **Participant Entry**: Enter Team ID, Table number, 10-digit phone number.
- [x] **Menu Browsing**: Only items with `available = true` can be ordered.
- [x] **Cart Management**: Add/decrement quantities, dynamic subtotals and totals.
- [x] **Checkout & Race Condition Safety**:
  - Select Cash or UPI.
  - Server-side price calculation and `FOR SHARE` stock check.
  - Double-click prevention (`client_request_id`).
- [x] **Real-Time Order Tracking**:
  - Shows order number, table number, items, and status.
  - Live transition from "Order placed (Waiting for delivery)" to "Order delivered (Completed)".
- [x] **Staff Authentication & RLS**:
  - Volunteers can only access `/volunteer` and `/volunteer/orders`.
  - Admin can access `/admin`, `/admin/orders`, `/admin/products`, and `/admin/history`.
- [x] **Volunteer Swipe-to-Deliver**:
  - Large touch-friendly table number.
  - Slider drag to mark delivered, preventing accidental clicks.
- [x] **Admin 1-Click Out-of-Stock**:
  - Toggle switch in `/admin/products` immediately sets `available = false`.
  - Participant browser reflects out-of-stock badge in real time without refreshing.
  - Server prevents checking out with out-of-stock items.
- [x] **Admin Live Dashboard**:
  - Real database counts for Total Orders, Delivered, Pending, Total Sales, Cash Sales, UPI Sales.
