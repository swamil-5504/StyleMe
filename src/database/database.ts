import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from '@/database/migrations';

const DATABASE_NAME = 'styleme.db';

let ready: Promise<SQLiteDatabase> | null = null;

/** Opens the app database once and runs pending migrations; every caller shares the same connection. */
export function getDatabase(): Promise<SQLiteDatabase> {
  if (!ready) {
    ready = (async () => {
      const db = await openDatabaseAsync(DATABASE_NAME);
      await migrateDatabase(db);
      return db;
    })().catch((error: unknown) => {
      ready = null; // allow a retry on the next call
      throw error;
    });
  }
  return ready;
}
