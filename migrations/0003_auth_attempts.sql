-- Rate-limit attempts (login/register/track/checkout). Identifiers are SHA-256 hashes.
CREATE TABLE IF NOT EXISTS auth_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bucket TEXT NOT NULL,
  ident TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_attempts_bucket_ident_time
  ON auth_attempts(bucket, ident, created_at);
