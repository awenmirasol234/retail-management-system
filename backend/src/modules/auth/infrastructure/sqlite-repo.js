import { fromSqliteBool, mapRows, toSqliteBool } from "../../../db/sqlite-mapping.js";
import { SESSION_QUERIES, USER_QUERIES } from "./queries.js";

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
  const insertStmt = database.prepare(USER_QUERIES.INSERT);
  const updateStmt = database.prepare(USER_QUERIES.UPDATE);
  const findByIdStmt = database.prepare(USER_QUERIES.FIND_BY_ID);
  const findByUsernameStmt = database.prepare(USER_QUERIES.FIND_BY_USERNAME);
  const listUsersStmt = database.prepare(USER_QUERIES.LIST_ALL);
  const countUsersStmt = database.prepare(USER_QUERIES.COUNT_ALL);
  const countActiveOwnersStmt = database.prepare(USER_QUERIES.COUNT_ACTIVE_OWNERS);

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
  const sessionColumns = database.prepare(SESSION_QUERIES.TABLE_INFO).all();
  let hasTokenHashedColumn = false;
  for (let index = 0; index < sessionColumns.length; index++) {
    if (sessionColumns[index].name === "token_hashed") {
      hasTokenHashedColumn = true;
      break;
    }
  }
  if (!hasTokenHashedColumn) {
    database.exec(SESSION_QUERIES.ADD_TOKEN_HASHED_COLUMN);
  }

  const legacySessions = database.prepare(SESSION_QUERIES.SELECT_LEGACY_SESSIONS).all();
  const migrateSessionStmt = database.prepare(SESSION_QUERIES.MIGRATE_LEGACY_SESSION);
  for (let index = 0; index < legacySessions.length; index++) {
    const legacySession = legacySessions[index];
    migrateSessionStmt.run(
      authCrypto.hashSessionToken(legacySession.token),
      legacySession.session_id
    );
  }

  const insertStmt = database.prepare(SESSION_QUERIES.INSERT);
  const findByTokenStmt = database.prepare(SESSION_QUERIES.FIND_BY_TOKEN);
  const deleteByTokenStmt = database.prepare(SESSION_QUERIES.DELETE_BY_TOKEN);
  const deleteByUserIdStmt = database.prepare(SESSION_QUERIES.DELETE_BY_USER_ID);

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
