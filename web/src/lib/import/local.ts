import { DEFAULT_IMPORT_FILTERS, type SourceFile } from './types'
import { isSourcePath } from './preflight'

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>
}

function relativePath(file: File): string {
  const path = file.webkitRelativePath || file.name
  return path.replaceAll('\\', '/').replace(/^\.\//, '').replace(/^\/+/, '')
}

async function readFile(path: string, file: File, maxFileBytes: number): Promise<SourceFile | null> {
  if (!isSourcePath(path, '')) return null
  if (file.size > maxFileBytes) return { path, source: '', bytes: file.size }
  const source = await file.text()
  return { path, source, bytes: new TextEncoder().encode(source).byteLength }
}

export async function readLocalFileList(files: FileList | File[], maxFileBytes = DEFAULT_IMPORT_FILTERS.maxFileBytes): Promise<SourceFile[]> {
  const selected = Array.from(files)
  const result: SourceFile[] = []
  for (const file of selected) {
    const source = await readFile(relativePath(file), file, maxFileBytes)
    if (source) result.push(source)
  }
  return result.sort((a, b) => a.path.localeCompare(b.path))
}

async function walkDirectory(handle: FileSystemDirectoryHandle, prefix: string, maxFileBytes: number): Promise<SourceFile[]> {
  const result: SourceFile[] = []
  for await (const [name, entry] of handle.entries()) {
    const path = prefix ? `${prefix}/${name}` : name
    if (entry.kind === 'directory') {
      result.push(...await walkDirectory(entry as FileSystemDirectoryHandle, path, maxFileBytes))
    } else if (entry.kind === 'file') {
      const file = await (entry as FileSystemFileHandle).getFile()
      const source = await readFile(path, file, maxFileBytes)
      if (source) result.push(source)
    }
  }
  return result
}

export async function pickLocalDirectory(maxFileBytes = DEFAULT_IMPORT_FILTERS.maxFileBytes): Promise<{ name: string; files: SourceFile[] }> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker
  if (!picker) throw new Error('当前浏览器不支持目录选择器，请使用“选择本地文件夹”文件输入。')
  const handle = await picker.call(window, { mode: 'read' })
  const files = await walkDirectory(handle, '', maxFileBytes)
  return { name: handle.name, files: files.sort((a, b) => a.path.localeCompare(b.path)) }
}

export function localFolderName(files: SourceFile[]): string {
  return files[0]?.path.split('/')[0] || '本地文件夹'
}
