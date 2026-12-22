import type { SQLiteDatabase } from 'expo-sqlite';

/** The database operations repositories use. Narrower than SQLiteDatabase so tests can supply an adapter. */
export type Database = Pick<
  SQLiteDatabase,
  'execAsync' | 'runAsync' | 'getFirstAsync' | 'getAllAsync' | 'withTransactionAsync'
>;
