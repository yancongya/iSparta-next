// 两个构建开关必须先读：它们决定输出目录、模板与 pages，
// 并且在 chainWebpack 里也要用（public/ 复制忽略）。
const isCepBuild = process.env.BUILD_TARGET === 'cep'
const isLandingDemo = process.env.VUE_APP_LANDING_DEMO === '1'

module.exports = {
  // 关掉生产 source map：默认 true 会把 .map 打进产物，
  // 等于把全部源码（含注释）随安装包发给每个用户，且体积翻倍
  productionSourceMap: false,
  pluginOptions: {
    electronBuilder: {
      preload: 'src/preload.js',
      nodeIntegration: false
    }
  },
  chainWebpack: (config) => {
    // electron-renderer target 会把 Node builtin 打成 require() external，
    // nodeIntegration:false 时 HMR 的 events 依赖会直接白屏
    config.target('web')
    config.resolve.alias.set('events', require.resolve('events/'))
    try { config.plugins.delete('hmr') } catch (e) { /* ignore */ }

    // CEP 构建：public/ 会被 copy-webpack-plugin 整棵复制进 outputDir
    // （targets/cep/ui），导致 ui/install/ 污染包内容——安装辅助应只存在于
    // 包根 install/（由 prepare-cep-payload / pack-cep-zip / CI 播种）。
    // ignore glob 相对 from 目录（public/），故写 install 与 install/**
    if (isCepBuild || isLandingDemo) {
      config.plugin('copy').tap((args) => {
        const patterns = args[0]
        for (const p of patterns) {
          p.ignore = [...(p.ignore || []), 'install', 'install/**']
          if (isLandingDemo) {
            p.ignore.push('bin', 'bin/**', 'lib', 'lib/**')
          }
        }
        return args
      })
    }
  },
  configureWebpack: {
    target: 'web'
  },
  devServer: {
    // Electron 关 HMR；CEP serve（BUILD_TARGET=cep）开热更
    hot: process.env.BUILD_TARGET === 'cep',
    liveReload: false,
    inline: false,
    before (app, server) {
      if (process.env.BUILD_TARGET !== 'cep') return
      // CEP 开发服务禁止缓存：CEF 会按启发式缓存 settings.html / lib/cs.js，
      // 导致 HMR 重载仍拿旧页面 / 旧桥脚本（真机排查过 window.ispartaCS 被旧缓存吞掉）。
      app.use((req, res, next) => {
        res.set('Cache-Control', 'no-store')
        next()
      })
      app.get('/dev-hmr-probe', (req, res) => {
        // The DEV bootstrap is opened from file:// inside CEP.
        res.set('Access-Control-Allow-Origin', 'null')
        res.set('Cache-Control', 'no-store')
        server.middleware.waitUntilValid(() => res.type('text').send('isparta-cep-hmr'))
      })
    },
    // HMR 下让 /lib/cep-bridge.js 可解析到 targets/cep/lib（禁止打进 bundle）
    contentBase: process.env.BUILD_TARGET === 'cep'
      ? require('path').join(__dirname, 'targets', 'cep')
      : undefined
  }
}

// 落地页 demo：同一份 src 的生产构建，产物不入库（CI 部署前重建）。
// 桌面端 → landing/demo；CEP 端（再叠加 BUILD_TARGET=cep）→ landing/demo-cep。
// 两个目录都必须是相对 publicPath，否则 Pages 子路径下静态资源 404。
if (isLandingDemo) {
  module.exports.outputDir = isCepBuild ? 'landing/demo-cep' : 'landing/demo'
  module.exports.publicPath = './'
}

// CEP 面板（W2u）：独立 entry 输出到 targets/cep/ui，复用 src/ui-next + util/processor
// 触发：BUILD_TARGET=cep（见 .env.cep 与 npm run build:cep / serve:cep）
if (isCepBuild) {
  module.exports.pages = {
    index: {
      entry: 'src/cep/main.js',
      // demo 模板去掉 /lib/ 桥外链：静态站没有 Node 桥，mock 由 mockup.js + mock-bridge 接管
      template: isLandingDemo ? 'src/cep/index.demo.html' : 'src/cep/index.html',
      filename: 'index.html'
    }
  }
  if (!isLandingDemo) {
    module.exports.pages.settings = {
      entry: 'src/cep/settings.js',
      template: 'src/cep/settings.html',
      filename: 'settings.html'
    }
    // 生产 CEP 产物入库（targets/cep/ui），文件名必须稳定，CI 才能对比漂移
    module.exports.outputDir = 'targets/cep/ui'
    module.exports.filenameHashing = false
  }
  module.exports.publicPath = './'
  module.exports.lintOnSave = false
}
