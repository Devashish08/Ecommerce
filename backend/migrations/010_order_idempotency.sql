-- SHA-256 hex of the client's Idempotency-Key. The key itself is never stored.
-- NULL for orders placed without a key.
ALTER TABLE orders
ADD COLUMN idempotency_key_hash TEXT CHECK (idempotency_key_hash IS NULL OR idempotency_key_hash ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX orders_shop_idempotency_key_idx ON orders (shop_id, idempotency_key_hash) WHERE idempotency_key_hash IS NOT NULL;
