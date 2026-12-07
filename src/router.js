import Vue from 'vue'
import Router from 'vue-router'
// 根路由挂网关而非 Home：网关内部分流「工作台 / 首启引导」（见 docs/PLAN-GUIDE-PAGES.md §5.1）
import RootGate from './ui-next/views/RootGate.vue'
// 首启引导独立窗的入口。⚠ 必须独立成路由，不能复用 '/'：
// RootGate 的引导浮层只对「没有自己窗口的一端」（CEP）为真（见 RootGate 注释），
// 引导窗若加载 '/' 就只会渲染出一份空态工作台 —— 使用指导在桌面端从不出现。
import Onboarding from './ui-next/onboarding/Onboarding.vue'
import OnboardingWhatsNew from './ui-next/onboarding/OnboardingWhatsNew.vue'
import { isUpgradeReplay } from './ui-next/onboarding/state'
import { APP_NAME } from './brand'

Vue.use(Router)

// 旧版 LandingPage 依赖 element-ui，已随自绘迁移一并下线。
// 顺带说明：原先的 ?legacy=1 回退其实一直是失效的——router.js 在 main.js 中
// 先于 store/index.js 求值，那时 window.storage 还没注入，forceLegacy 恒为 false。
// 需要回溯时从 git 历史恢复即可，不再保留这条会腐烂的旁路。
export default new Router({
  routes: [
    {
      // 主进程 openOnboardingWindow() 加载 index.html#/onboarding
      path: '/onboarding',
      name: 'onboarding',
      component: {
        render (h) { return h(isUpgradeReplay() ? OnboardingWhatsNew : Onboarding) }
      },
      meta: {
        title: APP_NAME
      }
    },
    {
      path: '/',
      name: 'ui-next',
      component: RootGate,
      meta: {
        title: APP_NAME
      }
    },
    {
      path: '*',
      redirect: '/'
    }
  ]
})
