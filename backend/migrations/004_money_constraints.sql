ALTER TABLE products
ADD CONSTRAINT chk_products_compare_price_gte_price
CHECK (compare_price IS NULL OR compare_price >= price);

ALTER TABLE orders
ADD CONSTRAINT chk_orders_amounts_non_negative
CHECK (subtotal >= 0 AND discount >= 0 AND delivery_charge >= 0 AND total >= 0);

ALTER TABLE orders
ADD CONSTRAINT chk_orders_discount_lte_subtotal
CHECK (discount <= subtotal);

ALTER TABLE orders
ADD CONSTRAINT chk_orders_total_consistency
CHECK (total = subtotal - discount + delivery_charge);

ALTER TABLE order_items
ADD CONSTRAINT chk_order_items_unit_price_non_negative
CHECK (unit_price_snapshot >= 0);

ALTER TABLE order_items
ADD CONSTRAINT chk_order_items_total_consistency
CHECK (total = unit_price_snapshot * quantity);
