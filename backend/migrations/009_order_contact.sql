-- Nullable for historical orders and compatibility with older API versions.
-- New checkouts validate and snapshot these fields before creating an order.
ALTER TABLE orders
ADD COLUMN contact_name TEXT CHECK (contact_name IS NULL OR char_length(contact_name) BETWEEN 1 AND 120),
ADD COLUMN contact_phone TEXT CHECK (contact_phone IS NULL OR contact_phone ~ '^[6-9][0-9]{9}$');
