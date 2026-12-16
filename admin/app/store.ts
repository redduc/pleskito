import { Pool, type PoolClient } from 'pg'
import { readFileSync } from 'node:fs'
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'

let pool: Pool | undefined
let schema: Promise<unknown> | undefined
function credential(name: string) {
  return readFileSync(
    (process.env.PLESKITO_KEYS || '/run/pleskito') + '/' + name,
    'utf8',
  ).trim()
}
export async function db() {
  if (!pool)
    pool = new Pool({
      host: process.env.PGHOST || '/var/run/postgresql',
      database: 'pleskito',
      user: 'pleskito_mgr',
      password: credential('pg'),
      max: 6,
      connectionTimeoutMillis: 5000,
    })
  schema ??= pool
    .query(
      `
    BEGIN;
    SELECT pg_advisory_xact_lock(827311);
    CREATE TABLE IF NOT EXISTS administrator (
      id int PRIMARY KEY CHECK (id=1), salt text NOT NULL, digest text NOT NULL, factor text NOT NULL,
      last_step bigint NOT NULL, recovery text[] NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      digest text PRIMARY KEY, expires timestamptz NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts (
      source text PRIMARY KEY, since timestamptz NOT NULL, failures int NOT NULL);
    CREATE TABLE IF NOT EXISTS apps (
      id uuid PRIMARY KEY, name text UNIQUE NOT NULL, config jsonb NOT NULL,
      previous jsonb, db_secret text, archived boolean NOT NULL DEFAULT false);
    COMMIT;
  `,
    )
    .catch((e) => {
      schema = undefined
      throw e
    })
  await schema
  return pool
}

// Session locks also protect DDL such as CREATE DATABASE, which cannot run in a transaction.
export async function locked<T>(
  key: string,
  task: (c: PoolClient) => Promise<T>,
) {
  const client = await (await db()).connect()
  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [key])
    return await task(client)
  } finally {
    client.release(true)
  }
}
export function seal(value: string, context: string) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv(
    'aes-256-gcm',
    Buffer.from(credential('key'), 'hex'),
    nonce,
  )
  cipher.setAAD(Buffer.from(context))
  return Buffer.concat([
    nonce,
    cipher.update(value, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64url')
}
export function open(value: string, context: string) {
  const data = Buffer.from(value, 'base64url')
  const cipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(credential('key'), 'hex'),
    data.subarray(0, 12),
  )
  cipher.setAAD(Buffer.from(context))
  cipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([
    cipher.update(data.subarray(12, -16)),
    cipher.final(),
  ]).toString('utf8')
}
