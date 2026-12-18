<template>
  <span
    class="is-brandload"
    :class="'is-brandload--' + size"
    role="img"
    :aria-label="label"
  >
    <!-- 品牌循环动画：public/isparta-next-media-state-cycle-loop.svg，
         与标题栏 hover / 顶栏品牌标 / 落地页首屏是同一份资产，
         动效（圆盘呼吸 + 播放标变形）已写在 SVG 的 SMIL 里，这里只用 <img> 引用。 -->
    <img
      v-show="!animFailed"
      class="is-brandload__anim"
      :src="animSrc"
      alt=""
      aria-hidden="true"
      decoding="async"
      @error="animFailed = true"
    />
    <!-- 减少动态偏好 / 动画资源缺失时退到静态品牌标：仍是同一枚 logo，不再转圈 -->
    <img
      class="is-brandload__static"
      :src="staticSrc"
      alt=""
      aria-hidden="true"
      decoding="async"
    />
  </span>
</template>

<script>
/**
 * 品牌标 loading：替代原「吃豆人」loader。
 *
 * 三处共用（任务状态 / 底栏运行计数 / 按钮内 loading），所以尺寸档与
 * aria-label 保持与 IsPacman 一致，替换时只需去掉 dot-count。
 * 动画资产本身是完整品牌标（荧光绿圆盘 + 深色播放标）：
 * - 深色主题主按钮（accent = #c8f542）上圆盘与背景同色，只剩播放标在动；
 * - 浅色主题（accent = 砖橙）上是一枚绿底动画标，与标题栏品牌标观感一致。
 */
export default {
  name: 'IsBrandLoader',
  props: {
    size: { type: String, default: 'sm' }, // xs | sm | md
    label: { type: String, default: 'loading' }
  },
  data () {
    return {
      // 资产缺失（打包漏拷 / 磁盘异常）时不要留一个空白洞，退静态标
      animFailed: false,
      animSrc: 'isparta-next-media-state-cycle-loop.svg',
      staticSrc: 'icons/icon-brand.svg'
    }
  }
}
</script>

<style lang="scss">
.is-brandload {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  line-height: 0;
  /* 圆盘自带底色，不再跟随 currentColor；尺寸由档位控制 */
  &--xs { width: 18px; }
  &--sm { width: 28px; }
  &--md { width: 40px; }

  img {
    display: block;
    width: 100%;
    height: auto;
  }

  /* 显隐规则必须带 img 前缀（0,2,1）：裸 .is-brandload__static 是 0,1,0，
     会被上面的 .is-brandload img（0,1,1）压过，导致静态标一直显示、
     与动画标并排成两个 logo。减少动态分支同理。 */
  img.is-brandload__static { display: none; }
}

/* 减少动态：定格在静态品牌标上（与标题栏静态标的观感一致），
   而不是让动画继续跑 —— 系统级偏好要真的生效 */
@media (prefers-reduced-motion: reduce) {
  .is-brandload img.is-brandload__anim { display: none; }
  .is-brandload img.is-brandload__static { display: block; }
}
</style>
