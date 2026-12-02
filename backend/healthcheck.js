const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port <= 0) {
  process.exit(1);
}

try {
  const response = await fetch("http://127.0.0.1:" + String(port) + "/api/health");
  if (!response.ok) {
    process.exit(1);
  }
} catch {
  process.exit(1);
}
