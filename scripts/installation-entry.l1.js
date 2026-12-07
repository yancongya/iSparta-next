const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const source = fs.readFileSync(path.join(__dirname, '../src/util/autoUpdate.js'), 'utf8')
  .replace(/^import .*$/gm, '')
  .replace(/^export default /gm, 'void ')
  .replace(/^export /gm, '')
const settings = fs.readFileSync(path.join(__dirname, '../src/components/globalSetting/globalSetting.vue'), 'utf8')

function fixture (platform, options = {}) {
  const opened = []
  const copies = []
  const downloads = []
  const handlers = new Map()
  const osPath = platform === 'win32' ? path.win32 : path.posix
  const execPath = platform === 'win32' ? 'C:\\Program Files\\iSparta-next\\isparta-next.exe' : '/Applications/iSparta-next.app/Contents/MacOS/isparta-next'
  const retained = osPath.join(osPath.dirname(execPath), 'maintenance-setup.exe')
  const files = new Set([options.cache, options.retained ? retained : undefined].filter(Boolean))
  const context = vm.createContext({
    process: { platform, execPath, arch: 'arm64', env: {} },
    app: {
      isPackaged: options.packaged !== false,
      getVersion: () => '3.10.6',
      getPath: () => 'C:\\Temp'
    },
    macPkg: {
      async download (version, arch, onProgress, args) {
        downloads.push([version, arch, args.versioned])
        if (!options.pkg) throw new Error('Package unavailable')
        return options.pkg
      }
    },
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    shell: {
      async openPath (file) {
        opened.push(file)
        return options.openError || ''
      }
    },
    require (name) {
      if (name === 'fs') return {
        existsSync: (file) => files.has(file),
        mkdtempSync: (prefix) => prefix + 'fixture',
        promises: {
          async copyFile (from, to) {
            assert.ok(files.has(from))
            copies.push([from, to])
            files.add(to)
          }
        }
      }
      if (name === 'path') return osPath
      throw new Error('Unexpected module: ' + name)
    }
  })
  vm.runInContext(source + '\nregisterAutoUpdateIpc()', context)
  if (options.cache) {
    vm.runInContext(`state.downloaded = true; state.file = ${JSON.stringify(options.cache)}`, context)
  }
  return {
    opened,
    copies,
    downloads,
    retained,
    request: () => handlers.get('updater:openInstaller')(),
    state: () => handlers.get('updater:autoState')()
  }
}

async function main () {
  assert.match(settings, /installationInfo\.desktop[\s\S]*installationInfo\.cep[\s\S]*@click="openInstallationWizard"/)
  assert.doesNotMatch(settings, /installationMaintenanceVisible/)
  assert.doesNotMatch(source, /showOpenDialog/)
  console.log('PASS installation details and the direct launch action share the settings panel')

  const exe = 'C:\\Downloads\\isparta-next-3.10.6-win-x64.exe'
  const pkg = '/tmp/isparta-next-3.10.6-mac-arm64.pkg'
  const windows = fixture('win32', { cache: exe })
  assert.equal((await windows.state()).canOpenInstaller, true)
  assert.equal((await windows.request()).ok, true)
  assert.deepEqual(windows.opened, [exe])
  assert.equal(windows.copies.length, 0)
  console.log('PASS Windows opens the cached upgrade package')

  const retainedWindows = fixture('win32', { retained: true })
  assert.equal((await retainedWindows.request()).ok, true)
  assert.equal((await retainedWindows.request()).ok, true)
  const copied = 'C:\\Temp\\isparta-maintenance-fixture\\maintenance-setup.exe'
  assert.deepEqual(retainedWindows.copies, [[retainedWindows.retained, copied]])
  assert.deepEqual(retainedWindows.opened, [copied, copied])
  console.log('PASS Windows launches the retained package from outside the install directory')

  const mac = fixture('darwin', { pkg })
  assert.equal((await mac.request()).ok, true)
  assert.deepEqual(mac.opened, [pkg])
  assert.deepEqual(mac.downloads, [['3.10.6', 'arm64', true]])
  console.log('PASS macOS obtains and opens the versioned package')

  for (const missing of [fixture('win32'), fixture('darwin')]) {
    assert.equal((await missing.request()).reason, 'installer-unavailable')
    assert.deepEqual(missing.opened, [])
  }
  console.log('PASS missing packages fail without launching a picker')

  const failed = fixture('win32', { cache: exe, openError: 'open failed' })
  assert.equal((await failed.request()).ok, false)
  console.log('PASS a failed shell launch is reported')

  for (const disabled of [fixture('linux'), fixture('win32', { packaged: false })]) {
    assert.equal((await disabled.state()).canOpenInstaller, false)
    assert.equal((await disabled.request()).ok, false)
    assert.deepEqual(disabled.opened, [])
  }
  console.log('PASS unsupported and unpackaged hosts cannot launch a package')
  console.log('7 checks passed')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
