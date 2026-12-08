-- CTMS Enterprise Phase 2 Runtime Migration 0006: Inventory & Working Capital
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS inventory_locations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  location_type TEXT NOT NULL DEFAULT 'WAREHOUSE' CHECK (location_type IN ('WAREHOUSE','PLANT','STORE','PORT_STOCKPILE')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'RAW_MATERIAL',
  unit_of_measure TEXT NOT NULL DEFAULT 'UNIT',
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  valuation_method TEXT NOT NULL DEFAULT 'WEIGHTED_AVERAGE' CHECK (valuation_method IN ('FIFO','WEIGHTED_AVERAGE')),
  standard_unit_cost_decimal TEXT NOT NULL DEFAULT '0.00',
  reorder_level_qty TEXT NOT NULL DEFAULT '0.00',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, sku)
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  location_id TEXT NOT NULL REFERENCES inventory_locations(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('OPENING','RECEIPT','ISSUE','TRANSFER_IN','TRANSFER_OUT','ADJUSTMENT')),
  movement_date TEXT NOT NULL,
  quantity_decimal TEXT NOT NULL,
  unit_cost_decimal TEXT NOT NULL,
  total_cost_decimal TEXT NOT NULL,
  reference_number TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS inventory_balances (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  location_id TEXT NOT NULL REFERENCES inventory_locations(id) ON DELETE CASCADE,
  quantity_on_hand TEXT NOT NULL DEFAULT '0.00',
  weighted_avg_cost_decimal TEXT NOT NULL DEFAULT '0.00',
  total_value_decimal TEXT NOT NULL DEFAULT '0.00',
  last_movement_date TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(item_id, location_id)
);

CREATE TABLE IF NOT EXISTS inventory_valuations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  valuation_date TEXT NOT NULL,
  valuation_method TEXT NOT NULL CHECK (valuation_method IN ('FIFO','WEIGHTED_AVERAGE')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  total_quantity TEXT NOT NULL,
  total_value_decimal TEXT NOT NULL,
  cogs_recognized_decimal TEXT NOT NULL DEFAULT '0.00',
  breakdown_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS inventory_forecasts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  target_dio_days TEXT NOT NULL,
  projected_cogs_decimal TEXT NOT NULL,
  projected_ending_inventory_decimal TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS working_capital_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  dso_days TEXT,
  dpo_days TEXT,
  dio_days TEXT,
  ccc_days TEXT,
  operating_nwc_decimal TEXT NOT NULL,
  nwc_change_decimal TEXT NOT NULL DEFAULT '0.00',
  wc_requirement_decimal TEXT NOT NULL DEFAULT '0.00',
  ar_turnover TEXT,
  ap_turnover TEXT,
  inventory_turnover TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, period_code, currency_code)
);

CREATE TABLE IF NOT EXISTS working_capital_assumptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  target_dso_days TEXT NOT NULL DEFAULT '45',
  target_dpo_days TEXT NOT NULL DEFAULT '40',
  target_dio_days TEXT NOT NULL DEFAULT '45',
  safety_stock_buffer_pct TEXT NOT NULL DEFAULT '10.00',
  revenue_growth_assumption_pct TEXT NOT NULL DEFAULT '8.00',
  effective_period TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT 'Finance Manager',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, effective_period)
);

CREATE INDEX IF NOT EXISTS idx_inv_movements_item_date ON inventory_movements(item_id, movement_date);
CREATE INDEX IF NOT EXISTS idx_wc_snapshots_company ON working_capital_snapshots(tenant_id, company_id, period_code);
