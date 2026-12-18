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


function cepFixture (platform, opts = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../public/lib/cep-bridge.js'), 'utf8')
  const start = source.indexOf('  function realCepRoot ()')
  const end = source.indexOf('  var ipc = {', start)
  const pp = platform === 'win32' ? path.win32 : path.posix
  const root = platform === 'win32' ? 'C:\\CEP\\io.github.isparta-next.dev' : '/tmp/CEP/io.github.isparta-next'
  const installed = platform === 'win32' ? 'D:\\Custom\\iSparta-next' : '/Applications/iSparta-next.app'
  const retained = pp.join(installed, 'maintenance-setup.exe')
  const entries = new Set(opts.noRoot ? [] : [pp.join(root, 'CSXS', 'manifest.xml')])
  if (opts.retained) { entries.add(retained); entries.add(pp.join(installed, 'Uninstall iSparta-next.exe')) }
  if (opts.desktop) entries.add(platform === 'win32' ? pp.join(installed, 'isparta-next.exe') : pp.join(installed, 'Contents', 'MacOS', 'isparta-next'))
  const downloaded = opts.downloaded ? pp.join(platform === 'win32' ? 'C:\\Temp' : '/tmp', platform === 'win32' ? 'verified.exe' : 'verified.pkg') : ''
  if (downloaded) entries.add(downloaded)
  const launches = [], copies = [], calls = []
  const ctx = vm.createContext({
    window: opts.preview ? {} : { __adobe_cep__: {} }, hasNode: true, nodePath: pp, process: { platform },
    nodeFs: {
      statSync(file) { if (!entries.has(file)) throw Error('missing'); return { isFile: () => true, size: 100 } },
      mkdtempSync: prefix => prefix + 'fixture',
      copyFileSync(from, to) { assert(entries.has(from)); copies.push([from,to]); entries.add(to) }
    },
    nodeOs: { tmpdir: () => platform === 'win32' ? 'C:\\Temp' : '/tmp', homedir: () => '/Users/demo' },
    existsSync: file => entries.has(file), extensionAppPath: () => root,
    dl: { active: !!opts.busy, downloaded: !!downloaded, verified: !!downloaded, file: downloaded },
    dlExpectedSha512: downloaded ? 'expected' : '', openingWizard: false,
    installSnapshot: () => ({ status: opts.installing ? 'installing' : 'idle' }), Buffer,
    execFile (cmd,args) {
      calls.push([cmd,args])
      if (args.includes('-Command')) return Promise.resolve({ok:true,stdout:JSON.stringify([{InstallLocation:installed,CepCommonPath:root}])})
      launches.push([cmd,args]); return Promise.resolve({ok:true})
    }
  })
  vm.runInContext(source.slice(start,end),ctx)
  ctx.hashWizardFile = () => Promise.resolve(opts.badHash ? 'modified' : 'expected')
  return { info: () => vm.runInContext('installationDetails()',ctx), open: () => vm.runInContext('openMaintenanceWizard()',ctx), desktop: () => vm.runInContext('openInstalledDesktop()',ctx), launches, copies, calls, root, retained }
}
async function cepChecks () {
  const good=cepFixture('win32',{retained:true,desktop:true})
  const info=(await good.info()).info
  assert.equal(info.cep[0],good.root);assert.equal(info.canOpenInstaller,true);assert.equal(good.launches.length,0)
  assert.equal((await good.open()).ok,true)
  assert.equal(good.copies[0][0],good.retained)
  const command=Buffer.from(good.launches[0][1].at(-1),'base64').toString('utf16le')
  assert.match(command,/Start-Process -FilePath/);assert.match(command,/-Verb RunAs/)
  assert.doesNotMatch(command,/\/S|self-update|RESULTFILE/)
  console.log('PASS CEP reads current registered root and opens a retained copy in interactive mode only')
  for(const f of [cepFixture('win32'),cepFixture('win32',{retained:true,preview:true}),cepFixture('win32',{retained:true,noRoot:true}),cepFixture('win32',{retained:true,busy:true}),cepFixture('win32',{retained:true,installing:true})]){
    assert.equal((await f.info()).info.canOpenInstaller,false);assert.equal((await f.open()).ok,false);assert.equal(f.launches.length,0)
  }
  console.log('PASS CEP missing/preview/stale/busy installation cannot launch')
  const only=cepFixture('win32',{retained:true})
  assert.equal((await only.info()).info.desktop,'');assert.equal((await only.info()).info.canOpenInstaller,true)
  assert.equal((await only.desktop()).ok,false);assert.equal(only.launches.length,0)
  console.log('PASS CEP-only registration exposes maintenance without pretending desktop is installed')
  const app=cepFixture('win32',{retained:true,desktop:true});assert.equal((await app.info()).info.canOpenDesktop,true);assert.equal((await app.desktop()).ok,true);const launch=Buffer.from(app.launches[0][1].at(-1),'base64').toString('utf16le');assert.match(launch,/isparta-next.exe/);assert.doesNotMatch(launch,/RunAs|maintenance-setup/);
  const macApp=cepFixture('darwin',{desktop:true});assert.equal((await macApp.desktop()).ok,true);assert.deepEqual(Array.from(macApp.launches[0][1]),['/Applications/iSparta-next.app']);
  console.log('PASS desktop launch targets registered program without elevation')
  const mac=cepFixture('darwin',{downloaded:true});assert.equal((await mac.info()).info.canOpenInstaller,true);assert.equal((await mac.open()).ok,true);assert.equal(mac.launches[0][0],'/usr/bin/open')
  const bad=cepFixture('darwin',{downloaded:true,badHash:true});assert.equal((await bad.open()).ok,false);assert.equal(bad.launches.length,0)
  assert.equal((await cepFixture('darwin').info()).info.canOpenInstaller,false)
  console.log('PASS macOS only opens verified local package, rejects changed hash, does not download')
}
async function main () {
  assert.match(settings, /installationInfo\.desktop[\s\S]*installationInfo\.cep[\s\S]*@click="openInstallationWizard"/)
  assert.doesNotMatch(settings, /installationMaintenanceVisible/)
  assert.match(settings, /class="gs-debug-copy gs-install-play"[^>]*:aria-label="\$t\('installationOpenDesktop'\)"[^>]*v-tip="\$t\('installationOpenDesktop'\)"[^>]*@click="openDesktopApp"/);
  for (const locale of ['zh-cn','zh-tw','en-us']) assert.match(fs.readFileSync(path.join(__dirname,'../src/locales',locale+'.js'),'utf8'), /"installationOpenDesktop"\s*:\s*"[^"]+"/)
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
  await cepChecks()
  console.log('12 checks passed')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
