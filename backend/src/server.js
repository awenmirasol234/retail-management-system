import "dotenv/config";
import { createApp } from "./app.js";

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error("Missing required environment variable: " + name);
  }
  return value;
}

const portValue = Number(requireEnv("PORT"));
if (!Number.isInteger(portValue) || portValue <= 0) {
  throw new Error("PORT must be a positive integer");
}
const databasePath = requireEnv("DATABASE_PATH");
const uploadsDir = requireEnv("UPLOADS_DIR");

const runtime = createApp({
  databasePath: databasePath,
  uploadsDir: uploadsDir
});

const server = runtime.app.listen(portValue, function onStarted() {
  console.log("Retail Management System API running on http://localhost:" + String(portValue));
});

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log("Received " + signal + ", shutting down gracefully...");
  server.close(function onServerClosed() {
    runtime.close();
    process.exit(0);
  });
}

process.on("SIGTERM", function onSigTerm() {
  shutdown("SIGTERM");
});

process.on("SIGINT", function onSigInt() {
  shutdown("SIGINT");
});
