const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error("DATABASE_URL must be set in the Render environment before running migrations.");
  process.exit(1);
}

let hostname;
try {
  const parsedUrl = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(parsedUrl.protocol)) {
    throw new Error("Unsupported database URL protocol.");
  }
  hostname = parsedUrl.hostname.toLowerCase();
} catch {
  console.error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  process.exit(1);
}

if (
  hostname === "localhost" ||
  hostname.endsWith(".localhost") ||
  hostname.startsWith("127.") ||
  hostname === "::1" ||
  hostname === "[::1]"
) {
  console.error("DATABASE_URL points to a loopback host; set it to the Render Postgres connection URL.");
  process.exit(1);
}
