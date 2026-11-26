// 稳定应用错误码。lib 层不 import 平台 SDK；app.ts 在边界把 AppError 映射为 BackendError。
export class AppError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code)
    this.name = 'AppError'
  }
}

export function fail(code: string, status: number): never {
  throw new AppError(code, status)
}