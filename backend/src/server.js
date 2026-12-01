import { app } from './app.js';
import { config } from './config.js';
import { pool, verifyRuntimeDatabaseRole } from './db/pool.js';

let server;

try {
  await verifyRuntimeDatabaseRole();
  server = app.listen(config.port, () => {
    console.log(`TechVerse API listening on port ${config.port}`);
  });
} catch {
  console.error('TechVerse API could not start. Check database connectivity and runtime-role configuration.');
  await pool.end();
  process.exitCode = 1;
}

async function shutdown() {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await pool.end();
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
