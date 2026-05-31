CREATE TABLE image_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  uploaded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  provider_public_id TEXT NOT NULL,
  secure_url TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  original_filename TEXT,
  content_type TEXT,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_public_id)
);

CREATE INDEX idx_image_assets_shop_id ON image_assets(shop_id);
CREATE INDEX idx_image_assets_uploaded_by_user_id ON image_assets(uploaded_by_user_id);
CREATE INDEX idx_image_assets_resource_type ON image_assets(resource_type);
