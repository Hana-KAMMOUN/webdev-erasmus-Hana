ALTER TABLE users
  ALTER COLUMN password_hash DROP NOT NULL,
  ADD COLUMN google_subject VARCHAR(255) UNIQUE,
  ADD CONSTRAINT users_have_identity CHECK (password_hash IS NOT NULL OR google_subject IS NOT NULL);
