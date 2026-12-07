BEGIN;
CREATE TABLE IF NOT EXISTS security_event (
  namespace TEXT NOT NULL REFERENCES prototype_dataset(namespace) ON DELETE CASCADE,
  id TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  data JSONB NOT NULL,
  PRIMARY KEY(namespace,id)
);
CREATE INDEX IF NOT EXISTS security_event_recent
  ON security_event(namespace,occurred_at DESC,id DESC);
INSERT INTO schema_migration(id) VALUES('008_security_events') ON CONFLICT DO NOTHING;
COMMIT;
