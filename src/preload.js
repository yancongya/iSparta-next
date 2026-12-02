// Preload: 仅桥接主进程 IPC，不直接 require fs/path/child_process（为 sandbox 铺路）
const { contextBridge, ipcRenderer } = require('electron')

const storagePathRef = { p: '' }

function sync (channel, ...args) {
  return ipcRenderer.sendSync(channel, ...args)
}

contextBridge.exposeInMainWorld('ispartaAPI', {
  ipc: {
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    send: (channel, ...args) => ipcRenderer.send(channel, ...args),
    on: (channel, callback) => {
      ipcRenderer.on(channel, (event, ...args) => callback(...args))
    }
  },
  // 无边框窗口的宿主动作（引导小窗自绘按钮用）。
  // 独立成一组而非混进 ipc：这些是「窗口」语义，不是通用消息通道，
  // 且 CEP / browser-mock 下整组不存在，调用方按存在性探测即可。
  window: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close'),
    // 订阅最大化状态变化 → 返回取消订阅函数
    onMaximizedChange: (callback) => {
      const listener = (event, value) => callback(!!value)
      ipcRenderer.on('win:maximized', listener)
      return () => ipcRenderer.removeListener('win:maximized', listener)
    }
  },
  fs: {
    existsSync: (p) => sync('fs:existsSync', p),
    readDataUrl: (p) => sync('fs:readDataUrl', p),
    statSize: (p) => sync('fs:statSize', p),
    // 只读文件头 N 字节（PNG IHDR 位深只需 26B）；不支持时返回 null
    readHead: (p, n) => {
      const r = sync('fs:readHead', p, n)
      if (!r || r.type === 'error') { return null }
      return Uint8Array.from(r.data || [])
    },
    ensureFileSync: (p) => sync('fs:ensureFileSync', p),
    ensureDirSync: (p) => sync('fs:ensureDirSync', p),
    readFileSync: (p, enc) => {
      const r = sync('fs:readFileSync', p, enc)
      if (!r || r.type === 'error') {
        throw new Error((r && r.error) || 'read failed')
      }
      if (r.type === 'bytes') {
        return Uint8Array.from(r.data)
      }
      return r.data
    },
    writeFileSync: (p, data, enc) => sync('fs:writeFileSync', p, data, enc),
    readdirSync: (p) => sync('fs:readdirSync', p),
    lstatSync: (p) => {
      const r = sync('fs:lstatSync', p)
      if (!r) { throw new Error('lstat failed') }
      return {
        isDirectory: () => !!r.isDirectory,
        isFile: () => !!r.isFile
      }
    },
    copy: (a, b) => ipcRenderer.invoke('fs:copy', a, b),
    copySync: (a, b) => sync('fs:copySync', a, b),
    writeFile: (p, data) => ipcRenderer.invoke('fs:writeFile', p, data),
    remove: (p) => ipcRenderer.invoke('fs:remove', p)
  },
  path: {
    join: (...args) => sync('path:join', args),
    dirname: (p) => sync('path:dirname', p),
    basename: (p, ext) => sync('path:basename', p, ext),
    get sep () { return sync('path:sep') }
  },
  os: {
    tmpdir: () => sync('os:tmpdir'),
    homedir: () => sync('os:homedir'),
    cpus: () => {
      const r = sync('os:cpus')
      return new Array(r && r.length ? r.length : 1).fill({})
    }
  },
  storage: {
    // 简易 JSON 文件存储（主进程 fs）
    setStoragePath: (p) => { sync('fs:ensureFileSync', p); storagePathRef.p = p },
    getItem: (key) => {
      const p = storagePathRef.p
      if (!p) { return null }
      let raw = null
      try {
        raw = sync('fs:readFileSync', p, 'utf8')
        if (raw && raw.type === 'text') { raw = raw.data }
        else { raw = null }
      } catch (e) { return null }
      try {
        const obj = JSON.parse(raw || '{}')
        if (obj && Object.prototype.hasOwnProperty.call(obj, key)) {
          const v = obj[key]
          return typeof v === 'string' ? v : JSON.stringify(v)
        }
        return null
      } catch (e) {
        return null
      }
    },
    setItem: (key, value) => {
      const p = storagePathRef.p
      if (!p) { return }
      let obj = {}
      try {
        let raw = sync('fs:readFileSync', p, 'utf8')
        if (raw && raw.type === 'text') { raw = raw.data } else { raw = '{}' }
        obj = JSON.parse(raw || '{}') || {}
      } catch (e) {
        obj = {}
      }
      obj[key] = typeof value === 'string' ? value : JSON.stringify(value)
      sync('fs:writeFileSync', p, JSON.stringify(obj), 'utf8')
    }
  },
  process: {
    cwd: () => sync('process:cwd'),
    env: {
      get NODE_ENV () { return sync('process:nodeEnv') }
    }
  },
  childProcess: {
    execFile: (command, args, options) => {
      return ipcRenderer.invoke('job:execFile', command, args, options)
    }
  },
  // 本地调试日志 HTTP 服务：服务在主进程，renderer 只做开关控制与日志 feed。
  // 与 CEP 侧 debugLog 桥同形（start/stop/status/feed），caller 按存在性探测即可。
  debugLog: {
    start: (port) => ipcRenderer.invoke('debugLog:start', port),
    stop: () => ipcRenderer.invoke('debugLog:stop'),
    status: () => ipcRenderer.invoke('debugLog:status'),
    feed: (entries) => ipcRenderer.send('debugLog:feed', entries)
  }
})
