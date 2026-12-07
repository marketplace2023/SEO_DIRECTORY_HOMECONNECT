BEGIN;
CREATE TABLE IF NOT EXISTS credential_review_log (
  namespace TEXT NOT NULL REFERENCES prototype_dataset(namespace) ON DELETE CASCADE,
  id TEXT NOT NULL,
  professional_id TEXT NOT NULL,
  reviewed_at TIMESTAMPTZ NOT NULL,
  data JSONB NOT NULL,
  PRIMARY KEY(namespace,id)
);
CREATE INDEX IF NOT EXISTS credential_review_log_recent
  ON credential_review_log(namespace,reviewed_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS credential_review_log_professional
  ON credential_review_log(namespace,professional_id,reviewed_at DESC,id DESC);
INSERT INTO schema_migration(id) VALUES('007_credential_reviews') ON CONFLICT DO NOTHING;
COMMIT;
