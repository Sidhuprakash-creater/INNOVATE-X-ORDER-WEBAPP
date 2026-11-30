-- ============================================================================
--  0003_delete_products.sql — allow admins to delete products at any time,
--  even if past orders referenced them (preserving order_items snapshots).
--
--  How to apply: Supabase Dashboard -> SQL Editor -> paste -> Run
--  Idempotent: safe to re-run.
-- ============================================================================

-- 1. Allow order_items.product_id to become NULL when a product is deleted
--    (product_name and price are already snapshotted on order_items).
alter table public.order_items
  alter column product_id drop not null;

alter table public.order_items
  drop constraint if exists order_items_product_id_fkey;

alter table public.order_items
  add constraint order_items_product_id_fkey
  foreign key (product_id) references public.products (id) on delete set null;

-- 2. Allow admins to DELETE from public.products via RLS.
drop policy if exists "products: only admin can delete" on public.products;
create policy "products: only admin can delete"
  on public.products for delete
  to authenticated
  using (public.is_admin());
