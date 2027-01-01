CREATE TABLE IF NOT EXISTS fragments (
  id TEXT PRIMARY KEY NOT NULL,
  entry TEXT UNIQUE NOT NULL,
  revision INTEGER NOT NULL,
  text TEXT NOT NULL,
  publishedAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  analysis TEXT NOT NULL,
  pending INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS impressions (
  impressionId TEXT PRIMARY KEY NOT NULL,
  readerId TEXT NOT NULL,
  sessionId TEXT NOT NULL,
  fragment TEXT NOT NULL,
  revision INTEGER NOT NULL,
  sequence INTEGER NOT NULL,
  started INTEGER NOT NULL,
  snapshot TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS impressions_by_start ON impressions(started);
