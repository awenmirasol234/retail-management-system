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

function configureDatabase(database, targetPath) {
  if (targetPath !== ":memory:") {
    database.exec("PRAGMA journal_mode = WAL");
  }
  database.exec("PRAGMA foreign_keys = ON");
}

function initializeSchema(database) {
  database.exec(SCHEMA_SQL);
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

// shortcut: in-memory promise queue serializes concurrent writes in single Node process, upgrade to external locking if multiple API server instances share the SQLite file.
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
