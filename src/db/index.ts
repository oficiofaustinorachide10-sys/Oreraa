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
            connectionTimeoutMillis: 15000,
          }
        : {
            host: process.env['SQL_HOST'],
            user: process.env['SQL_USER'],
            password: process.env['SQL_PASSWORD'],
            database: process.env['SQL_DB_NAME'],
            max: 10,
            connectionTimeoutMillis: 15000,
          },
    );

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

let dbInstance: NodePgDatabase<typeof schema>;

if (hasDatabaseConfig) {
  try {
    const pool = createPool();
    dbInstance = drizzle(pool, { schema });
  } catch {
    console.warn('[AI Studio] Database connection failed — using in-memory mock');
    dbInstance = createMockDb(schema) as unknown as NodePgDatabase<typeof schema>;
  }
} else {
  console.warn('[AI Studio] Database not configured — using in-memory mock');
  dbInstance = createMockDb(schema) as unknown as NodePgDatabase<typeof schema>;
}

export const db = dbInstance;
