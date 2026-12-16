import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { createMockDb } from './mockDb.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const hasDatabaseConfig = Boolean(
  process.env['SQL_HOST']?.trim() || process.env['DATABASE_URL']?.trim(),
);

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(
      process.env['DATABASE_URL']
        ? {
            connectionString: process.env['DATABASE_URL'],
            max: 10,
            connectionTimeoutMillis: 4000,
          }
        : {
            host: process.env['SQL_HOST'],
            user: process.env['SQL_USER'],
            password: process.env['SQL_PASSWORD'],
            database: process.env['SQL_DB_NAME'],
            max: 10,
            connectionTimeoutMillis: 4000,
          },
    );

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

let activeDb: NodePgDatabase<typeof schema>;
let postgresAvailable: boolean | null = hasDatabaseConfig ? null : false;
let readinessPromise: Promise<boolean> | null = null;

if (hasDatabaseConfig) {
  try {
    const pool = createPool();
    activeDb = drizzle(pool, { schema });
  } catch {
    console.warn('[ORERA] Database connection failed — using in-memory fallback');
    postgresAvailable = false;
    activeDb = createMockDb(schema) as unknown as NodePgDatabase<typeof schema>;
  }
} else {
  console.warn('[ORERA] Database not configured — using in-memory fallback');
  activeDb = createMockDb(schema) as unknown as NodePgDatabase<typeof schema>;
}

export async function ensureDatabaseReady(): Promise<boolean> {
  if (postgresAvailable !== null) {
    return postgresAvailable;
  }
  if (readinessPromise) {
    return readinessPromise;
  }

  readinessPromise = (async () => {
    try {
      const pool = createPool();
      await pool.query('SELECT 1');
      postgresAvailable = true;
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[ORERA] PostgreSQL unavailable (${msg}) — switching to in-memory database`);
      postgresAvailable = false;
      activeDb = createMockDb(schema) as unknown as NodePgDatabase<typeof schema>;
      const badPool = global._postgresPool;
      global._postgresPool = undefined;
      if (badPool) {
        void badPool.end().catch(() => {});
      }
      return false;
    } finally {
      readinessPromise = null;
    }
  })();

  return readinessPromise;
}

export const db: NodePgDatabase<typeof schema> = new Proxy({} as NodePgDatabase<typeof schema>, {
  get(_target, prop) {
    const target = activeDb as unknown as Record<PropertyKey, unknown>;
    const value = Reflect.get(target, prop, target);
    return typeof value === 'function' ? value.bind(target) : value;
  },
});
