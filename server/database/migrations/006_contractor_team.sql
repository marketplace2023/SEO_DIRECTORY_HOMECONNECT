CREATE TABLE IF NOT EXISTS contractor_team_role (
  namespace TEXT NOT NULL,
  professional_id TEXT NOT NULL,
  data JSONB NOT NULL,
  PRIMARY KEY (namespace, professional_id)
);
CREATE TABLE IF NOT EXISTS contractor_team_activity (
  namespace TEXT NOT NULL,
  professional_id TEXT NOT NULL,
  id TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  data JSONB NOT NULL,
  PRIMARY KEY (namespace, professional_id, id)
);
CREATE INDEX IF NOT EXISTS contractor_team_activity_at
  ON contractor_team_activity (namespace, professional_id, occurred_at DESC);
