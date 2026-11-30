/**
 * 微信小程序本地版本化目录文件缓存（FileSystemManager）。
 *
 * 目录快照在线上是不可变版本（vYYYYMMDDHHMMSS-hash），按版本目录落盘到
 * USER_DATA_PATH/qhyb-cache/<version>/<key>.gz 后，二次冷启动免下载，
 * 目录切换新版本时自动清理旧版本文件夹，不堆积存储。
 * H5 及不支持 FileSystemManager 的环境自动静默降级为无操作。
 */

interface WxFs {
  readFile(opts: { filePath: string; success: (res: { data: ArrayBuffer | string }) => void; fail: () => void }): void
  writeFile(opts: { filePath: string; data: ArrayBuffer; success?: () => void; fail?: () => void }): void
  mkdir(opts: { dirPath: string; recursive?: boolean; success?: () => void; fail?: () => void }): void
  readdir(opts: { dirPath: string; success: (res: { files: string[] }) => void; fail?: () => void }): void
  rmdir(opts: { dirPath: string; recursive?: boolean; success?: () => void; fail?: () => void }): void
}

type WxGlobal = {
  env?: { USER_DATA_PATH?: string }
  getFileSystemManager?: () => WxFs
}

function wxFs(): { fs: WxFs; root: string } | null {
  const g = typeof globalThis !== 'undefined' ? (globalThis as unknown as { wx?: WxGlobal }).wx : undefined
  if (!g || typeof g.getFileSystemManager !== 'function' || !g.env?.USER_DATA_PATH) return null
  try {
    return { fs: g.getFileSystemManager(), root: `${g.env.USER_DATA_PATH}/qhyb-cache` }
  } catch {
    return null
  }
}

function safeName(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_')
}

let prunedVersion = ''

/** 异步清理非当前版本的旧缓存目录，防止长期使用占满小程序 200MB 配额。 */
export function pruneOldDiskCaches(keepVersion: string): void {
  if (!keepVersion || prunedVersion === keepVersion) return
  prunedVersion = keepVersion
  const env = wxFs()
  if (!env) return
  const { fs, root } = env
  fs.readdir({
    dirPath: root,
    success: (res) => {
      const files = Array.isArray(res.files) ? res.files : []
      files.forEach((name) => {
        if (name && name !== keepVersion) {
          fs.rmdir({ dirPath: `${root}/${name}`, recursive: true })
        }
      })
    },
    fail: () => undefined,
  })
}

export function readDiskGzip(version: string, key: string): Promise<Uint8Array | null> {
  const env = wxFs()
  if (!env || !version || !key) return Promise.resolve(null)
  const filePath = `${env.root}/${safeName(version)}/${safeName(key)}.gz`
  return new Promise((resolve) => {
    env.fs.readFile({
      filePath,
      success: (res) => {
        if (res.data instanceof ArrayBuffer && res.data.byteLength > 0) {
          resolve(new Uint8Array(res.data))
          return
        }
        resolve(null)
      },
      fail: () => resolve(null),
    })
  })
}

export function writeDiskGzip(version: string, key: string, bytes: Uint8Array): void {
  const env = wxFs()
  if (!env || !version || !key || !bytes || !bytes.byteLength) return
  const dirPath = `${env.root}/${safeName(version)}`
  const filePath = `${dirPath}/${safeName(key)}.gz`
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  env.fs.mkdir({
    dirPath,
    recursive: true,
    success: () => {
      env.fs.writeFile({ filePath, data: buf as ArrayBuffer })
    },
    fail: () => {
      env.fs.writeFile({ filePath, data: buf as ArrayBuffer })
    },
  })
}
