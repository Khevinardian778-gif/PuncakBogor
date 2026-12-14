CREATE TABLE login_attempts (
  bucket TEXT PRIMARY KEY,
  period INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX login_attempts_period ON login_attempts(period);
