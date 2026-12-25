import { neonConfig, Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import WebSocket from 'ws';
import { env } from '@/env';
import * as schema from './schema';

// Required in Node.js environments so Neon interactive transactions work over WebSockets
neonConfig.webSocketConstructor = WebSocket;

const globalForDb = globalThis as unknown as {
  neonPool?: Pool;
};

const pool =
  globalForDb.neonPool ??
  new Pool({
    connectionString: env.DATABASE_URL,
    max: 5,
  });

if (env.NODE_ENV !== 'production') {
  globalForDb.neonPool = pool;
}

export const db = drizzle({ client: pool, schema });

export type Database = typeof db;
