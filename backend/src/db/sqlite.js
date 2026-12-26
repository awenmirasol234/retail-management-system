import fs from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const SCHEMA_PATH = path.join(import.meta.dirname, "schema.sql");
const SCHEMA_SQL = fs.readFileSync(SCHEMA_PATH, "utf8");

function resolveDatabasePath(databasePath) {
  if (databasePath) {
    return databasePath;
  }
  return ":memory:";
}

function prepareDatabaseDirectory(targetPath) {
  if (targetPath === ":memory:") {
    return;
  }
  const folderPath = path.dirname(targetPath);
  fs.mkdirSync(folderPath, { recursive: true });
}

const CURRENT_SCHEMA_VERSION = 1;

function configureDatabase(database, targetPath) {
  if (targetPath !== ":memory:") {
    database.exec("PRAGMA journal_mode = WAL");
    database.exec("PRAGMA synchronous = NORMAL");
    database.exec("PRAGMA busy_timeout = 5000");
  }
  database.exec("PRAGMA foreign_keys = ON");
}

function getUserVersion(database) {
  const row = database.prepare("PRAGMA user_version").get();
  if (!row || typeof row.user_version !== "number") {
    return 0;
  }
  return row.user_version;
}

export function applyMigrations(database, migrations) {
  let version = getUserVersion(database);
  const list = migrations || [];
  for (let index = 0; index < list.length; index = index + 1) {
    const migration = list[index];
    if (migration.version > version) {
      database.exec("BEGIN IMMEDIATE");
      try {
        migration.up(database);
        database.exec("PRAGMA user_version = " + String(migration.version));
        database.exec("COMMIT");
        version = migration.version;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    }
  }
  return version;
}

function initializeSchema(database) {
  database.exec(SCHEMA_SQL);
  if (getUserVersion(database) < CURRENT_SCHEMA_VERSION) {
    database.exec("PRAGMA user_version = " + String(CURRENT_SCHEMA_VERSION));
  }
}

export function openSqliteDatabase(databasePath) {
  const targetPath = resolveDatabasePath(databasePath);
  prepareDatabaseDirectory(targetPath);

  const database = new DatabaseSync(targetPath);
  configureDatabase(database, targetPath);
  initializeSchema(database);
  return database;
}

function createTransactionGate() {
  let releaseTransaction;
  const transactionGate = new Promise(function waitForTransaction(resolve) {
    releaseTransaction = resolve;
  });
  return {
    promise: transactionGate,
    release: releaseTransaction
  };
}

function createSavepointName(transaction) {
  transaction.depth = transaction.depth + 1;
  return "sp_" + String(transaction.depth);
}

async function runNestedTransaction(database, work, transaction) {
  const savepointName = createSavepointName(transaction);

  database.exec("SAVEPOINT " + savepointName);
  try {
    const result = await work();
    database.exec("RELEASE SAVEPOINT " + savepointName);
    return result;
  } catch (error) {
    database.exec("ROLLBACK TO SAVEPOINT " + savepointName);
    database.exec("RELEASE SAVEPOINT " + savepointName);
    throw error;
  } finally {
    transaction.depth = transaction.depth - 1;
  }
}

async function runRootTransaction(database, transactionStorage, work) {
  const transaction = { depth: 0 };
  return transactionStorage.run(transaction, async function runTransaction() {
    database.exec("BEGIN IMMEDIATE");
    try {
      const result = await work();
      database.exec("COMMIT");
      return result;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  });
}

export function createSqliteUnitOfWork(database) {
  const transactionStorage = new AsyncLocalStorage();
  let transactionQueue = Promise.resolve();

  async function waitForTransaction(work) {
    const gate = createTransactionGate();
    const previousTransaction = transactionQueue;
    transactionQueue = transactionQueue.then(function waitForPreviousTransaction() {
      return gate.promise;
    });
    await previousTransaction;

    try {
      return await runRootTransaction(database, transactionStorage, work);
    } finally {
      gate.release();
    }
  }

  return {
    async run(work) {
      const activeTransaction = transactionStorage.getStore();
      if (activeTransaction) {
        return runNestedTransaction(database, work, activeTransaction);
      }
      return waitForTransaction(work);
    }
  };
}
