import { fromSqliteBool, mapRows, toSqliteBool } from "../db/sqlite-mapping.js";

function mapUserRow(row) {
  if (!row) {
    return null;
  }
  return {
    user_id: row.user_id,
    username: row.username,
    full_name: row.full_name,
    role: row.role,
    pin_hash: row.pin_hash,
    pin_salt: row.pin_salt,
    is_active: fromSqliteBool(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function mapSessionRow(row) {
  if (!row) {
    return null;
  }
  return {
    session_id: row.session_id,
    user_id: row.user_id,
    token: row.token,
    expires_at: row.expires_at,
    created_at: row.created_at
  };
}

export function createSqliteUserRepository(database) {
  const insertStmt = database.prepare(`
    INSERT INTO users (
      user_id, username, full_name, role, pin_hash, pin_salt, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const updateStmt = database.prepare(`
    UPDATE users
    SET full_name = ?, role = ?, pin_hash = ?, pin_salt = ?, is_active = ?, updated_at = ?
    WHERE user_id = ?
  `);

  const findByIdStmt = database.prepare(`
    SELECT * FROM users WHERE user_id = ?
  `);

  const findByUsernameStmt = database.prepare(`
    SELECT * FROM users WHERE lower(username) = lower(?)
  `);

  const listUsersStmt = database.prepare(`
    SELECT * FROM users ORDER BY full_name ASC
  `);

  const countUsersStmt = database.prepare(`
    SELECT count(*) as count FROM users
  `);

  const countActiveOwnersStmt = database.prepare(`
    SELECT count(*) as count FROM users
    WHERE role = 'OWNER' AND is_active = 1
  `);

  return {
    async createUser(user) {
      insertStmt.run(
        user.user_id,
        user.username,
        user.full_name,
        user.role,
        user.pin_hash,
        user.pin_salt,
        toSqliteBool(user.is_active),
        user.created_at,
        user.updated_at
      );
      return mapUserRow(user);
    },

    async updateUser(userId, fields) {
      updateStmt.run(
        fields.full_name,
        fields.role,
        fields.pin_hash,
        fields.pin_salt,
        toSqliteBool(fields.is_active),
        fields.updated_at,
        userId
      );
      const row = findByIdStmt.get(userId);
      return mapUserRow(row);
    },

    async findById(userId) {
      const row = findByIdStmt.get(userId);
      return mapUserRow(row);
    },

    async findByUsername(username) {
      const row = findByUsernameStmt.get(username);
      return mapUserRow(row);
    },

    async listUsers() {
      const rows = listUsersStmt.all();
      return mapRows(rows, mapUserRow);
    },

    async countUsers() {
      const row = countUsersStmt.get();
      return row.count;
    },

    async countActiveOwners() {
      const row = countActiveOwnersStmt.get();
      return row.count;
    }
  };
}

export function createSqliteSessionRepository(database, authCrypto) {
  const sessionColumns = database.prepare("PRAGMA table_info(user_sessions)").all();
  let hasTokenHashedColumn = false;
  for (let index = 0; index < sessionColumns.length; index++) {
    if (sessionColumns[index].name === "token_hashed") {
      hasTokenHashedColumn = true;
      break;
    }
  }
  if (!hasTokenHashedColumn) {
    database.exec(
      "ALTER TABLE user_sessions ADD COLUMN token_hashed INTEGER NOT NULL DEFAULT 0"
    );
  }

  const legacySessions = database
    .prepare("SELECT session_id, token FROM user_sessions WHERE token_hashed = 0")
    .all();
  const migrateSessionStmt = database.prepare(
    "UPDATE user_sessions SET token = ?, token_hashed = 1 WHERE session_id = ?"
  );
  for (let index = 0; index < legacySessions.length; index++) {
    const legacySession = legacySessions[index];
    migrateSessionStmt.run(
      authCrypto.hashSessionToken(legacySession.token),
      legacySession.session_id
    );
  }

  const insertStmt = database.prepare(`
    INSERT INTO user_sessions (
      session_id, user_id, token, token_hashed, expires_at, created_at
    ) VALUES (?, ?, ?, 1, ?, ?)
  `);

  const findByTokenStmt = database.prepare(`
    SELECT * FROM user_sessions WHERE token = ?
  `);

  const deleteByTokenStmt = database.prepare(`
    DELETE FROM user_sessions WHERE token = ?
  `);

  const deleteByUserIdStmt = database.prepare(`
    DELETE FROM user_sessions WHERE user_id = ?
  `);

  return {
    async createSession(session) {
      insertStmt.run(
        session.session_id,
        session.user_id,
        authCrypto.hashSessionToken(session.token),
        session.expires_at,
        session.created_at
      );
      return mapSessionRow(session);
    },

    async findByToken(token) {
      const row = findByTokenStmt.get(authCrypto.hashSessionToken(token));
      return mapSessionRow(row);
    },

    async deleteByToken(token) {
      deleteByTokenStmt.run(authCrypto.hashSessionToken(token));
      return true;
    },

    async deleteByUserId(userId) {
      deleteByUserIdStmt.run(userId);
      return true;
    }
  };
}
