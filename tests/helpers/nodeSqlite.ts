/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';

import type { Database } from '@/database/types';

type Param = string | number | null;

function params(args: unknown[]): Param[] {
  if (args.length === 1 && Array.isArray(args[0])) return args[0] as Param[];
  return args as Param[];
}

/** Runs repository SQL against a real in-memory SQLite (Node's built-in driver) in Jest. */
export function createTestDatabase(): Database & { close(): void } {
  const db = new DatabaseSync(':memory:');
  const api = {
    async execAsync(source: string) {
      db.exec(source);
    },
    async runAsync(source: string, ...args: unknown[]) {
      const r = db.prepare(source).run(...params(args));
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getFirstAsync<T>(source: string, ...args: unknown[]) {
      return (db.prepare(source).get(...params(args)) as T | undefined) ?? null;
    },
    async getAllAsync<T>(source: string, ...args: unknown[]) {
      return db.prepare(source).all(...params(args)) as T[];
    },
    async withTransactionAsync(task: () => Promise<void>) {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close(),
  };
  return api as unknown as Database & { close(): void };
}
