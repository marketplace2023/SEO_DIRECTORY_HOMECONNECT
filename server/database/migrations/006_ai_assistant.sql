BEGIN;
CREATE TABLE IF NOT EXISTS ai_conversation (
  namespace TEXT NOT NULL,
  id TEXT NOT NULL,
  owner_key TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (namespace, id)
);
CREATE INDEX IF NOT EXISTS ai_conversation_owner_idx
  ON ai_conversation (namespace, owner_key, updated_at DESC);
CREATE TABLE IF NOT EXISTS ai_message (
  namespace TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  id TEXT NOT NULL,
  position INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (namespace, conversation_id, id),
  FOREIGN KEY (namespace, conversation_id)
    REFERENCES ai_conversation (namespace, id) ON DELETE CASCADE
);
INSERT INTO schema_migration(id) VALUES('006_ai_assistant') ON CONFLICT DO NOTHING;
COMMIT;
