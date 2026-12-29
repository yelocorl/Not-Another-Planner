import { readFile } from 'node:fs/promises';
import pg from 'pg';

export const createDb = async (url) => {
  const pool = new pg.Pool({ connectionString: url });
  pool.on('error', (e) => console.error('Database connection error:', e.message));
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  return pool;
};
