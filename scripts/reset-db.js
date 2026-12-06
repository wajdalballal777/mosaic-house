// Deletes the local SQLite database so it is recreated (with fresh workshop sessions) on next start.
import { rmSync } from 'node:fs';
import { config } from '../server/lib/env.js';
for (const suffix of ['', '-wal', '-shm']) rmSync(config.databasePath + suffix, { force: true });
console.log('Database removed:', config.databasePath);
