-- ============================================================================
-- Hackathon Snack Ordering & Delivery System
-- Optional Initial Product Menu Setup (Real Products - No Fake Orders)
-- ============================================================================
-- Run this in Supabase SQL Editor AFTER running 0001_init.sql
-- if you want to preload typical hackathon snack items.

insert into public.products (name, description, price, available)
values
  ('Veg Grilled Sandwich', 'Toasted vegetable sandwich with mint chutney and cheese', 40.00, true),
  ('French Fries', 'Crispy salted potato fries with ketchup', 50.00, true),
  ('Cold Drink (Can)', 'Chilled soda can (300ml)', 30.00, true),
  ('Classic Maggi', 'Hot 2-minute masala noodles with chopped veggies', 40.00, true),
  ('Hot Masala Chai', 'Freshly brewed ginger-cardamom milk tea', 15.00, true),
  ('Filter Coffee', 'Hot brewed South Indian style filter coffee', 20.00, true),
  ('Potato Chips Packet', 'Crispy salted potato wafers', 20.00, true),
  ('Chocolate Energy Bar', 'Quick energy chocolate wafer bar', 25.00, true)
on conflict do nothing;
