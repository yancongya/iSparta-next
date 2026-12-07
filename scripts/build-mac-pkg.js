#!/usr/bin/env node
/* Build one product installer with two installable payloads. */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const root = path.resolve(__dirname, '..')
const arch = process.argv[process.argv.indexOf('--arch') + 1]
if (!['x64', 'arm64'].includes(arch)) {
  console.error('Usage: node scripts/build-mac-pkg.js --arch x64|arm64')
  process.exit(2)
}
if (process.platform !== 'darwin') {
  console.error('macOS pkg must be assembled on macOS')
  process.exit(2)
}
const version = require(path.join(root, 'package.json')).version
const appDir = path.join(root, 'dist_electron', arch === 'arm64' ? 'mac-arm64' : 'mac')
const app = path.join(appDir, 'iSparta-next.app')
const cep = path.join(app, 'Contents', 'Resources', 'cep', 'io.github.isparta-next')
if (!fs.existsSync(path.join(cep, 'CSXS', 'manifest.xml')) || !fs.existsSync(path.join(cep, 'version.json'))) {
  console.error('Packaged .app is missing its CEP payload:', cep)
  process.exit(1)
}
const out = path.join(root, 'dist_electron', `isparta-next-${version}-mac-${arch}.pkg`)
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'isparta-mac-pkg-'))
function run (command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} exited ${result.status}`)
}
try {
  const payload = path.join(temp, 'payload', 'Applications')
  fs.mkdirSync(payload, { recursive: true })
  fs.cpSync(app, path.join(payload, 'iSparta-next.app'), { recursive: true, preserveTimestamps: true })
  const cepPayload = path.join(temp, 'cep-payload')
  fs.mkdirSync(cepPayload)
  fs.cpSync(cep, path.join(cepPayload, 'io.github.isparta-next'), { recursive: true, preserveTimestamps: true })
  run('pkgbuild', ['--root', path.join(temp, 'payload'), '--identifier', 'io.github.isparta-next', '--version', version, '--install-location', '/', path.join(temp, 'desktop.pkg')])
  run('pkgbuild', ['--root', cepPayload, '--scripts', path.join(root, 'scripts', 'mac-pkg'), '--identifier', 'io.github.isparta-next.cep', '--version', version, '--install-location', '/Library/Application Support/iSparta', path.join(temp, 'cep.pkg')])
  const distribution = path.join(temp, 'Distribution.xml')
  fs.writeFileSync(distribution, `<?xml version="1.0" encoding="UTF-8"?>
<installer-gui-script minSpecVersion="2">
  <title>iSparta-next</title>
  <options customize="always" hostArchitectures="${arch === 'x64' ? 'x86_64' : 'arm64'}"/>
  <domains enable_anywhere="false" enable_currentUserHome="false" enable_localSystem="true"/>
  <choices-outline>
    <line choice="desktop"/>
    <line choice="cep"/>
  </choices-outline>
  <choice id="desktop" title="iSparta-next Desktop">
    <pkg-ref id="io.github.isparta-next"/>
  </choice>
  <choice id="cep" title="After Effects Extension">
    <pkg-ref id="io.github.isparta-next.cep"/>
  </choice>
  <pkg-ref id="io.github.isparta-next" version="${version}">desktop.pkg</pkg-ref>
  <pkg-ref id="io.github.isparta-next.cep" version="${version}">cep.pkg</pkg-ref>
</installer-gui-script>
`)
  const resources = path.join(temp, 'Resources')
  const translations = {
    en: ['iSparta-next Desktop', 'After Effects Extension'],
    'zh-Hans': ['iSparta-next 桌面版', 'After Effects 扩展'],
    'zh-Hant': ['iSparta-next 桌面版', 'After Effects 擴充功能']
  }
  const keys = translations.en
  for (const [locale, values] of Object.entries(translations)) {
    const folder = path.join(resources, locale + '.lproj')
    fs.mkdirSync(folder, { recursive: true })
    const strings = keys.map((key, index) => `${JSON.stringify(key)} = ${JSON.stringify(values[index])};`)
    fs.writeFileSync(path.join(folder, 'Localizable.strings'), strings.join('\n') + '\n')
  }
  run('productbuild', ['--distribution', distribution, '--package-path', temp, '--resources', resources, out])
  console.log(out)
} finally {
  fs.rmSync(temp, { recursive: true, force: true })
}
