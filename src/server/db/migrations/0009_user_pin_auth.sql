-- CTMS Enterprise Migration 0009: User & PIN Authentication
PRAGMA foreign_keys = ON;

ALTER TABLE users ADD COLUMN username TEXT;
ALTER TABLE users ADD COLUMN pin_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
  ON users(lower(username))
  WHERE username IS NOT NULL;
