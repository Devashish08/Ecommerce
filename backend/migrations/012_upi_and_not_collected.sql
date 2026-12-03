-- Manual UPI payment and the not_collected order status.
--
-- Each CHECK is dropped by its generated name (verified against a database built
-- from migrations 001 to 011) and added again with the new value. A name that is
-- wrong makes the DROP fail, so the migration stops and rolls back instead of
-- leaving the old constraint in place.

-- A pickup order the customer did not come for, or a delivery order the customer
-- could not be reached for.
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN (
  'pending', 'confirmed', 'processing', 'ready', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'not_collected'
));

-- UPI is paid to the shop's own UPI address; the shop marks the order paid. The
-- payments row of that collection carries the order's method, so it lists the
-- same values.
ALTER TABLE orders DROP CONSTRAINT orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('cod', 'pay_at_store', 'upi'));

ALTER TABLE payments DROP CONSTRAINT payments_method_check;
ALTER TABLE payments ADD CONSTRAINT payments_method_check CHECK (method IN ('cod', 'pay_at_store', 'upi'));
