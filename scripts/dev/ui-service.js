// Vue CLI 4 在处理 --skip-plugins 前就 require 插件；从服务元数据中排除 Electron。
const path = require('path')
const Service = require('@vue/cli-service/lib/Service')
const root = path.resolve(__dirname, '../..')
const pkg = JSON.parse(JSON.stringify(require('../../package.json')))
delete pkg.devDependencies['vue-cli-plugin-electron-builder']
const raw = process.argv.slice(2)
const args = require('minimist')(raw)
const landingDemo = args._[0] === 'build' && args.mode === 'landing-demo'
if (!landingDemo && !['serve', 'lint'].includes(args._[0])) throw new Error('UI 入口仅支持 serve / lint / landing-demo 构建')
if (landingDemo) {
  process.env.NODE_ENV = 'production'
  process.env.VUE_APP_LANDING_DEMO = '1'
  // --cep：同一份源码走 CEP 入口，产物落 landing/demo-cep（见 vue.config.js）。
  // vue-cli 不认识这个开关，解析前先摘掉，避免被当成未知选项。
  if (args.cep) process.env.BUILD_TARGET = 'cep'
}
delete args.cep
const rawArgs = raw.filter(a => a !== '--cep')
new Service(root, { pkg }).run(args._[0], args, rawArgs).catch(error => {
  console.error(error)
  process.exitCode = 1
})
