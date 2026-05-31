CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('cod', 'pay_at_store')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid')) DEFAULT 'pending',
  amount INT NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  collection_reference TEXT,
  collected_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  collected_at TIMESTAMPTZ,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (currency = UPPER(currency)),
  CHECK (status != 'paid' OR collected_at IS NOT NULL)
);

CREATE INDEX idx_payments_order_id ON payments(order_id);
CREATE INDEX idx_payments_shop_id ON payments(shop_id);
CREATE INDEX idx_payments_collected_by_user_id ON payments(collected_by_user_id);
CREATE INDEX idx_payments_created_at ON payments(created_at);

CREATE UNIQUE INDEX uq_payments_paid_order
ON payments(order_id)
WHERE status = 'paid';
