-- Migration 0015: User-Scoped Dashboard Personalization & Presets
-- Strictly isolated per tenant_id + user_id; never overrides RBAC permissions.

CREATE TABLE IF NOT EXISTS dashboard_user_layouts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dashboard_key TEXT NOT NULL,
  preset_name TEXT NOT NULL DEFAULT 'DEFAULT',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
  role_template TEXT NOT NULL DEFAULT 'EXECUTIVE',
  widget_order_json TEXT NOT NULL DEFAULT '[]',
  hidden_widgets_json TEXT NOT NULL DEFAULT '[]',
  widget_sizes_json TEXT NOT NULL DEFAULT '{}',
  filter_preset_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, user_id, dashboard_key, preset_name)
);

CREATE INDEX IF NOT EXISTS idx_dashboard_user_layouts_lookup
  ON dashboard_user_layouts (tenant_id, user_id, dashboard_key);
