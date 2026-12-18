<template>
  <label class="is-switchwrap" :class="{ 'is-disabled': disabled }">
    <span
      class="is-switch"
      :class="{ 'is-on': checked }"
      role="switch"
      tabindex="0"
      :aria-checked="String(checked)"
      :aria-disabled="String(disabled)"
      @click="toggle"
      @keydown.space.prevent="toggle"
      @keydown.enter.prevent="toggle"
    >
      <!-- 融球滤镜：先高斯模糊、再把 alpha 拉过阈值，多颗色块的粘连处会被抹圆成液态异形。
           0×0 内联 SVG 只作滤镜定义宿主，不能 display:none，否则 url(#id) 引用失配。 -->
      <svg class="is-switch__defs" aria-hidden="true" focusable="false" width="0" height="0">
        <defs>
          <filter :id="gooId" x="-40%" y="-150%" width="180%" height="400%" color-interpolation-filters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
              result="goo"
            />
          </filter>
        </defs>
      </svg>
      <span class="is-switch__goo" :style="{ filter: 'url(#' + gooId + ')' }" aria-hidden="true">
        <span class="is-switch__blob is-switch__blob--pool"></span>
        <span class="is-switch__blob is-switch__blob--neck"></span>
        <span class="is-switch__blob is-switch__blob--orb"></span>
        <span class="is-switch__blob is-switch__blob--drop-a"></span>
        <span class="is-switch__blob is-switch__blob--drop-b"></span>
      </span>
      <span class="is-switch__knob" aria-hidden="true"></span>
    </span>
    <span v-if="hasText" class="is-switchwrap__label"><slot>{{ label }}</slot></span>
  </label>
</template>

<script>
let gooSeed = 0

export default {
  name: 'IsSwitch',
  model: { prop: 'value', event: 'input' },
  props: {
    value: { type: [Boolean, String, Number], default: false },
    label: { type: String, default: '' },
    trueValue: { default: true },
    falseValue: { default: false },
    disabled: { type: Boolean, default: false }
  },
  data () {
    return {
      // 每个实例独立滤镜 id：同页多个开关互不串用，也避开 HMR 时旧节点残留
      gooId: 'is-switch-goo-' + (++gooSeed)
    }
  },
  computed: {
    checked () { return this.value === this.trueValue },
    hasText () { return !!(this.$slots.default || this.label) }
  },
  methods: {
    toggle () {
      if (this.disabled) return
      const next = this.checked ? this.falseValue : this.trueValue
      this.$emit('input', next)
      this.$emit('change', next)
    }
  }
}
</script>
