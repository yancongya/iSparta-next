<template>
  <div class="root-gate">
    <!-- 工作台常驻挂载：引导浮层只是覆盖其上，关闭后 Home 的状态不丢 -->
    <home />

    <transition name="rg-fade">
      <onboarding v-if="overlay && !showWhatsNew" />
    </transition>

    <transition name="rg-fade">
      <onboarding-whats-new v-if="overlay && showWhatsNew" />
    </transition>
  </div>
</template>

<script>
/**
 * 根网关：决定「显示工作台」还是「显示首启引导」。
 *
 * 为什么不挂路由：CEP 侧没有 vue-router（src/cep/main.js 直接 render Home），
 * 用网关可以让两端共用同一套引导组件，接线各改一行。
 *
 *   桌面：src/router.js 的 `/` 路由 component → RootGate
 *   CEP ：src/cep/main.js 的 render → RootGate
 *
 * ⚠ overlay 只对「没有自己的窗口可开」的一端为真：
 *   · 桌面引导是独立无边框小窗（见 onboarding/state.js），此窗口只是工作台，
 *     state.open 恒 false —— 早期版本在这里再叠一层会导致引导弹两次。
 *   · CEP 在 AE 面板内，没有窗口可开，仍靠这层浮层。
 *
 * ⚠ 由此推论：桌面引导窗**不能**加载 '/'（那会渲染成第二份空态工作台）。
 *   它走专属路由 `#/onboarding`（见 router.js），直接挂 Onboarding 组件；
 *   主进程 openOnboardingWindow() 负责 loadURL 带上这个 hash。
 *
 * 首启与升级后的引导判定在这里完成；桌面向主进程报告首帧就绪，
 * 主进程等待该信号后再显示工作台或打开指导页，避免先闪现主界面。
 */
import Home from './Home.vue'
import Onboarding from '../onboarding/Onboarding.vue'
import OnboardingWhatsNew from '../onboarding/OnboardingWhatsNew.vue'
import { state, shouldAutoOpen, open as openOnboarding, isUpgradeReplay } from '../onboarding/state'
import hostAdapter from '../../util/host-env'

export default {
  name: 'RootGate',
  components: { Home, Onboarding, OnboardingWhatsNew },
  data () {
    // guiding：本次是「demo 外壳托管的引导」。引导一结束就给父页面回信号，
    // 由外壳决定何时露出双 tab 面板（见 landing/dev/dev.js）。
    return { guiding: false }
  },
  computed: {
    isStandalone () { return hostAdapter.kind === 'electron' },
    // state 是 Vue.observable 单例，引导内部的 close/finish 会直接驱动这里
    overlay () { return !this.isStandalone && state.open },
    // CEP 升级复播：用轻量「更新说明」单屏替代完整 7 步引导
    showWhatsNew () { return !this.isStandalone && state.open && state.mode === 'upgrade' }
  },
  watch: {
    /* 引导关闭（开始使用 / 跳过 / 关闭）→ 通知父级外壳。只有 guiding 态才发，
       保证首页 hero、04 区块那些常驻 iframe 不会误触发外壳逻辑。 */
    overlay (open) {
      if (open || !this.guiding) { return }
      this.guiding = false
      if (typeof window === 'undefined' || !window.parent || window.parent === window) { return }
      try { window.parent.postMessage('isparta-demo-guide-done', '*') } catch (e) { /* 跨域受限时外壳有自己的兜底 */ }
    }
  },
  created () {
    // 挂载前判定：main.js 已完成 ThemeManager.init() / syncLocaleFromStorage()，
    // 此刻 storage 路径已绑定，读得到真实标记。
    // 落地页嵌入的开发 mockup 直接展示工作台；真实 CEP 与普通预览仍走首启引导。
    const search = (typeof window !== 'undefined' && window.location.search) || ''
    const isLandingDemo = process.env.VUE_APP_LANDING_DEMO === '1'
    const landingEmbed = process.env.NODE_ENV === 'development' &&
      /[?&]mock=1(?:&|$)/.test(search) &&
      /[?&]embed=landing(?:&|$)/.test(search)
    /* 交互式 Demo 弹窗（/dev/ 页）：先走引导，点「开始使用 / 跳过」后才露出双 tab 面板。
       用 guide=1 显式开启 —— 首页 hero 与 04 区块的常驻面板不带该参数，观感保持不变。
       这里故意不看 shouldAutoOpen()：demo 每次打开都要完整演示一遍流程。 */
    if (isLandingDemo && /[?&]guide=1(?:&|$)/.test(search)) {
      this.guiding = true
      openOnboarding()
    } else if (!isLandingDemo && !landingEmbed && shouldAutoOpen()) {
      openOnboarding()
    }
    if (this.isStandalone) {
      try {
        const api = typeof window !== 'undefined' && window.ispartaAPI
        if (api && api.ipc && typeof api.ipc.send === 'function') {
          api.ipc.send('app:ready')
        }
      } catch (e) { /* 主进程保留启动兜底，不阻断工作台 */ }
    }
  }
}
</script>

<style>
.root-gate {
  height: 100%;
}

/* 引导浮层整体淡入 / 淡出 */
.rg-fade-enter-active,
.rg-fade-leave-active {
  transition: opacity var(--is-dur-base) var(--is-ease-std);
}

.rg-fade-enter,
.rg-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .rg-fade-enter-active,
  .rg-fade-leave-active {
    transition: none;
  }
}
</style>
