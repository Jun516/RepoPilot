import { createProfile, type LearningProfile } from '@repopilot/mastery'

// 本机学习档案存储（V0.4 A2）。
// 只存本机 localStorage，按 repoId + 完整 pack.repo.commit 隔离；刷新保留、切仓库不串数据。
// 外层 archive 带独立 version: 1（不复用冻结 pack 的 SCHEMA_VERSION）。
// 不含 userId/API Key/会话内容/模型配置；不产生任何网络请求；不做云同步/登录/排名/import/DB。
// localStorage 不可用或配额失败 → 内存档案（仅本次页面有效）；损坏或未来版本 → 停用持久化并提示，不静默覆盖原值。

export const STORAGE_KEY = 'repopilot.learning-profile.v1'
export const ARCHIVE_VERSION = 1

export type StorageStatus = 'persistent' | 'memory' | 'disabled'

interface Archive {
  version: number
  profiles: Record<string, LearningProfile>
}

let status: StorageStatus = 'persistent'
let memoryArchive: Archive = { version: ARCHIVE_VERSION, profiles: {} }
let initialized = false

export function profileKey(repoId: string, repoVersion: string): string {
  return `${repoId}@${repoVersion}`
}

function storageAvailable(): boolean {
  try {
    const probe = '__repopilot_learning_probe__'
    localStorage.setItem(probe, '1')
    localStorage.removeItem(probe)
    return true
  } catch {
    return false
  }
}

function isProfileShape(value: unknown): value is LearningProfile {
  const p = value as Partial<LearningProfile>
  return Boolean(
    p && typeof p.repoId === 'string' && typeof p.repoVersion === 'string'
    && Array.isArray(p.modules) && Array.isArray(p.attempts),
  )
}

function init(): void {
  if (initialized) return
  initialized = true
  if (!storageAvailable()) {
    status = 'memory'
    return
  }
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    status = 'memory'
    return
  }
  if (raw === null) {
    status = 'persistent'
    return
  }
  try {
    const parsed = JSON.parse(raw) as Archive
    // 仅识别已知 version 1；未来版本或结构损坏 → 停用持久化，保留原值不覆盖。
    if (!parsed || typeof parsed !== 'object' || parsed.version !== ARCHIVE_VERSION || typeof parsed.profiles !== 'object' || parsed.profiles === null) {
      status = 'disabled'
      return
    }
    memoryArchive = { version: ARCHIVE_VERSION, profiles: parsed.profiles }
    status = 'persistent'
  } catch {
    status = 'disabled'
  }
}

function persist(): void {
  if (status !== 'persistent') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryArchive))
  } catch {
    // 配额失败等 → 退化为内存档案。
    status = 'memory'
  }
}

export function getStorageStatus(): StorageStatus {
  init()
  return status
}

export function getProfile(repoId: string, repoVersion: string): LearningProfile | null {
  init()
  const stored = memoryArchive.profiles[profileKey(repoId, repoVersion)]
  return isProfileShape(stored) ? stored : null
}

export function getOrCreateProfile(repoId: string, repoVersion: string): LearningProfile {
  return getProfile(repoId, repoVersion) ?? createProfile(repoId, repoVersion)
}

export function saveProfile(profile: LearningProfile): void {
  init()
  memoryArchive.profiles[profileKey(profile.repoId, profile.repoVersion)] = profile
  persist()
}

// 清空只删除当前 repoId@commit profile，其他仓库保留。
export function clearProfile(repoId: string, repoVersion: string): void {
  init()
  delete memoryArchive.profiles[profileKey(repoId, repoVersion)]
  persist()
}