ALTER TABLE audit_logs
ADD COLUMN actor_role TEXT CHECK (
  actor_role IS NULL
  OR actor_role IN ('super_admin', 'shop_admin', 'customer')
),
ADD COLUMN request_id TEXT;

CREATE INDEX idx_audit_logs_actor_role ON audit_logs(actor_role);
CREATE INDEX idx_audit_logs_request_id ON audit_logs(request_id);
