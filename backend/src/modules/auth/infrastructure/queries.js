export const USER_QUERIES = {
  INSERT: `
    INSERT INTO users (
      user_id, username, full_name, role, pin_hash, pin_salt, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  UPDATE: `
    UPDATE users
    SET full_name = ?, role = ?, pin_hash = ?, pin_salt = ?, is_active = ?, updated_at = ?
    WHERE user_id = ?
  `,
  FIND_BY_ID: `
    SELECT * FROM users WHERE user_id = ?
  `,
  FIND_BY_USERNAME: `
    SELECT * FROM users WHERE lower(username) = lower(?)
  `,
  LIST_ALL: `
    SELECT * FROM users ORDER BY full_name ASC
  `,
  COUNT_ALL: `
    SELECT count(*) as count FROM users
  `,
  COUNT_ACTIVE_OWNERS: `
    SELECT count(*) as count FROM users
    WHERE role = 'OWNER' AND is_active = 1
  `
};

export const SESSION_QUERIES = {
  TABLE_INFO: "PRAGMA table_info(user_sessions)",
  ADD_TOKEN_HASHED_COLUMN:
    "ALTER TABLE user_sessions ADD COLUMN token_hashed INTEGER NOT NULL DEFAULT 0",
  SELECT_LEGACY_SESSIONS: "SELECT session_id, token FROM user_sessions WHERE token_hashed = 0",
  MIGRATE_LEGACY_SESSION:
    "UPDATE user_sessions SET token = ?, token_hashed = 1 WHERE session_id = ?",
  INSERT: `
    INSERT INTO user_sessions (
      session_id, user_id, token, token_hashed, expires_at, created_at
    ) VALUES (?, ?, ?, 1, ?, ?)
  `,
  FIND_BY_TOKEN: `
    SELECT * FROM user_sessions WHERE token = ?
  `,
  DELETE_BY_TOKEN: `
    DELETE FROM user_sessions WHERE token = ?
  `,
  DELETE_BY_USER_ID: `
    DELETE FROM user_sessions WHERE user_id = ?
  `
};
