const assert = require('assert')
const { EventEmitter } = require('events')
const fs = require('fs')
const os = require('os')
const path = require('path')
const vm = require('vm')
const { spawnSync } = require('child_process')

const root = path.resolve(__dirname, '..')
const source = fs.readFileSync(path.join(root, 'src/util/macPkgUpdate.js'), 'utf8')
const calls = []
const sandbox = {
  module: { exports: {} },
  require (name) {
    if (name !== 'child_process') return require(name)
    return {
      spawn (file, args) {
        const child = new EventEmitter()
        child.stderr = new EventEmitter()
        calls.push({ file, args })
        process.nextTick(() => child.emit('exit', 0))
        return child
      }
    }
  }
}
function testLocalizedProduct () {
  const script = path.join(root, 'scripts/build-mac-pkg.js')
  const writes = new Map()
  const commands = []
  vm.runInNewContext(fs.readFileSync(script, 'utf8'), {
    __dirname: path.dirname(script),
    process: { argv: ['node', script, '--arch', 'arm64'], platform: 'darwin' },
    console: { log () {} },
    require (name) {
      if (name.endsWith('package.json')) return { version: '3.10.6' }
      if (name === 'fs') return {
        existsSync: () => true, mkdtempSync: () => '/fixture',
        cpSync () {}, mkdirSync () {}, rmSync () {},
        writeFileSync: (file, text) => writes.set(file, text)
      }
      if (name === 'path') return path.posix
      if (name === 'child_process') return {
        spawnSync (command, args) {
          commands.push([command, args])
          return { status: 0 }
        }
      }
      return require(name)
    }
  })
  const distribution = writes.get('/fixture/Distribution.xml')
  const product = commands.find(([command]) => command === 'productbuild')[1]
  assert.strictEqual(product[product.indexOf('--resources') + 1], '/fixture/Resources')
  for (const [locale, desktop, cep] of [
    ['en', 'iSparta-next Desktop', 'After Effects Extension'],
    ['zh-Hans', 'iSparta-next 桌面版', 'After Effects 扩展'],
    ['zh-Hant', 'iSparta-next 桌面版', 'After Effects 擴充功能']
  ]) {
    const strings = writes.get('/fixture/Resources/' + locale + '.lproj/Localizable.strings')
    for (const [key, translated] of [['iSparta-next Desktop', desktop], ['After Effects Extension', cep]]) {
      assert.ok(distribution.includes('title="' + key + '"'))
      assert.ok(strings.includes(JSON.stringify(key) + ' = ' + JSON.stringify(translated) + ';'))
    }
  }
  console.log('PASS macOS productbuild receives three localized choice resources')
}

function testPostinstall (fixture) {
  const bash = process.platform === 'win32'
    ? path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe')
    : '/bin/bash'
  if (!fs.existsSync(bash)) {
    console.log('SKIP: Bash unavailable for the isolated postinstall fixture')
    return 0
  }
  const id = 'io.github.isparta-next'
  const support = path.join(fixture, 'Library', 'Application Support')
  const source = path.join(support, 'iSparta', id)
  const target = path.join(support, 'Adobe', 'CEP', 'extensions', id)
  function writePayload (dir, version, extension = id) {
    fs.mkdirSync(path.join(dir, 'CSXS'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'CSXS', 'manifest.xml'), `<Extension Id="${extension}"/>`)
    fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify({ version }))
  }
  const targetVersion = () => JSON.parse(fs.readFileSync(path.join(target, 'version.json'), 'utf8')).version
  const script = path.join(root, 'scripts/mac-pkg/postinstall').replace(/\\/g, '/')
  const run = () => {
    const result = spawnSync(bash, [script, '', '', fixture.replace(/\\/g, '/')], {
      encoding: 'utf8',
      timeout: 15000
    })
    if (result.error) throw result.error
    return result
  }

  writePayload(target, '3.10.3')
  writePayload(source, '3.10.6')
  const upgraded = run()
  assert.strictEqual(upgraded.status, 0, upgraded.stderr)
  assert.strictEqual(targetVersion(), '3.10.6')
  console.log('PASS CEP-only 3.10.3 to 3.10.6 replaces the existing copy')

  fs.unlinkSync(path.join(source, 'version.json'))
  const incomplete = run()
  assert.notStrictEqual(incomplete.status, 0)
  assert.match(incomplete.stderr, /payload is incomplete/)
  assert.strictEqual(targetVersion(), '3.10.6')
  console.log('PASS an incomplete payload preserves the installed copy')

  writePayload(source, '3.10.7')
  writePayload(target, 'foreign', 'another.extension')
  const foreign = run()
  assert.notStrictEqual(foreign.status, 0)
  assert.match(foreign.stderr, /not owned by this product/)
  assert.strictEqual(targetVersion(), 'foreign')
  console.log('PASS an unrelated extension directory is preserved')
  return 3
}

async function main () {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'isparta-mac-choices-l1-'))
  const fakeRoot = { ...fs }
  const captured = []
  fakeRoot.mkdtempSync = () => fs.mkdtempSync(path.join(fixture, 'install-'))
  fakeRoot.writeFileSync = (file, data) => {
    captured.push({ file, data })
    fs.writeFileSync(file, data)
  }
  const originalRequire = sandbox.require
  sandbox.require = (name) => name === 'fs' ? fakeRoot : originalRequire(name)
  vm.runInNewContext(source, sandbox)

  try {
    for (const [desktop, cep] of [[true, false], [false, true], [true, true]]) {
      await sandbox.module.exports.install('/tmp/test package.pkg', { desktop, cep })
      const { file, data } = captured.at(-1)
      assert.match(data, new RegExp(`<string>desktop</string>[\\s\\S]*?<integer>${+desktop}</integer>`))
      assert.match(data, new RegExp(`<string>cep</string>[\\s\\S]*?<integer>${+cep}</integer>`))
      assert.strictEqual(calls.at(-1).file, '/usr/bin/osascript')
      assert.ok(calls.at(-1).args[1].includes('-applyChoiceChangesXML'))
      assert.ok(!fs.existsSync(file))
      console.log(`PASS desktop=${desktop} cep=${cep}`)
    }
    testLocalizedProduct()
    console.log(`${4 + testPostinstall(fixture)} checks passed`)
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
