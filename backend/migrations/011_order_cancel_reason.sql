-- Who or what cancelled the order. NULL for orders that are not cancelled and for
-- orders cancelled before this column existed.
ALTER TABLE orders
ADD COLUMN cancel_reason TEXT CHECK (cancel_reason IS NULL OR cancel_reason IN ('customer', 'shop', 'expired'));

-- Serves the guest order limit (count by shop and phone) and the expiry scan
-- (oldest first). It holds only the guest orders that still wait for the shop.
CREATE INDEX orders_pending_guest_idx ON orders (shop_id, guest_phone, created_at) WHERE status = 'pending' AND user_id IS NULL;
