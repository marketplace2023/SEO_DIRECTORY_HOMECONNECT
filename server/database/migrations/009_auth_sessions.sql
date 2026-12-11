BEGIN;
CREATE TABLE IF NOT EXISTS auth_session (
  token_hash TEXT PRIMARY KEY,
  namespace TEXT NOT NULL REFERENCES prototype_dataset(namespace) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_session_user ON auth_session(namespace,user_id);
INSERT INTO schema_migration(id) VALUES('009_auth_sessions') ON CONFLICT DO NOTHING;
COMMIT;
