import { fail } from './errors.ts'

// 平台注入的 Supabase SDK 的最小结构面（见 sites-building function-backend 示例）。
// 多次 SDK 调用不是一个事务；被保护写必须用单行条件更新 + 返回行数判定。
export interface DbResult {
  data: Record<string, unknown>[] | null
  error: { code: string; status?: number } | null
}

export interface DbFilter extends Promise<DbResult> {
  eq(column: string, value: unknown): DbFilter
  order(column: string, options?: { ascending?: boolean }): DbFilter
  limit(count: number): DbFilter
  select(columns?: string): DbFilter
}

export interface DbMutation extends Promise<DbResult> {
  select(columns?: string): DbFilter
}

export interface DbTable {
  select(columns?: string): DbFilter
  insert(row: Record<string, unknown>): DbMutation
  insertIfAbsent(row: Record<string, unknown>, options: { onConflict: string }): DbMutation
  update(patch: Record<string, unknown>): DbFilter
  // 契约无 ON DELETE 级联：删除方自己按顺序删子表，并靠 .select() 回读判断是否真删到。
  delete(): DbFilter
}

export interface DbClient {
  from(table: string): DbTable
}

export type DbRow = Record<string, unknown>

// provider 原文不出边界：DB 错误一律映射为稳定应用码。
export function rows(result: DbResult): DbRow[] {
  if (result.error) fail('service_unavailable', 503)
  return result.data ?? []
}

export function str(row: DbRow, column: string): string {
  const value = row[column]
  if (typeof value !== 'string') fail('service_unavailable', 503)
  return value
}

export function optStr(row: DbRow, column: string): string | undefined {
  const value = row[column]
  if (value === null || value === undefined) return undefined
  if (typeof value !== 'string') fail('service_unavailable', 503)
  return value
}

export function num(row: DbRow, column: string): number {
  const value = row[column]
  if (typeof value !== 'number' || !Number.isFinite(value)) fail('service_unavailable', 503)
  return value
}

export function strArray(row: DbRow, column: string): string[] {
  const value = row[column]
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    fail('service_unavailable', 503)
  }
  return value as string[]
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

export async function sha256Hex(value: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}