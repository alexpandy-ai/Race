-- Optional PostgreSQL schema. The default runtime uses the JSON file store in DATA_DIR.
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY,
  weights JSONB NOT NULL,
  theme TEXT NOT NULL DEFAULT 'light'
);

CREATE TABLE IF NOT EXISTS prerace_snapshots (
  id TEXT PRIMARY KEY,
  country TEXT NOT NULL,
  race_date DATE NOT NULL,
  course_id TEXT NOT NULL,
  race_number INTEGER NOT NULL,
  payload JSONB NOT NULL,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accuracy_records (
  id TEXT PRIMARY KEY,
  country TEXT NOT NULL,
  race_date DATE NOT NULL,
  course_name TEXT NOT NULL,
  distance TEXT,
  race_class TEXT,
  race_number INTEGER NOT NULL,
  predicted_first TEXT,
  actual_winner TEXT,
  first_hit BOOLEAN NOT NULL,
  top_two_hit BOOLEAN NOT NULL,
  top_three_hit BOOLEAN NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
