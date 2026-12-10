<template>
  <section class="ob-pane ob-pane--center">
    <div class="ob-demo"><welcome-demo /></div>

    <p class="ob-tagline">{{ $t('obWelcomeSub') }}</p>

    <ul class="ob-mini">
      <li
        v-for="m in minis"
        :key="m.title"
        class="ob-mini__item"
        :class="{ 'is-action': !!m.action }"
        :role="m.action ? 'button' : null"
        :tabindex="m.action ? 0 : null"
        :aria-label="m.aria || null"
        @click="onMini(m)"
        @keydown.enter="onMini(m)"
        @keydown.space.prevent="onMini(m)"
      >
        <span class="ob-mini__ico"><is-icon :name="m.icon" size="sm" /></span>
        <span class="ob-mini__t">{{ m.title }}</span>
        <span class="ob-mini__d">{{ m.text }}</span>
      </li>
    </ul>

    <p class="ob-note">{{ $t('obWelcomeHint') }}</p>

    <!-- 欢迎页唯一主按钮：点它进第 2 步，外壳 .ob 从 glow-full 切到 solid 不透明面板。
         文案复用 obDone（开始使用），不新增 i18n key；箭头纯装饰。 -->
    <button type="button" class="ob-welcome-start" @click="$emit('start')">
      <span>{{ $t('obDone') }}</span>
      <span class="ob-welcome-start__arrow" aria-hidden="true">↗</span>
    </button>
  </section>
</template>

<script>
/** 首启 · 欢迎：项目 logo + 字标 + 一句定位 + 三枚能力小面板。主题/语言在右上角设置里随时可改。 */
import WelcomeDemo from '../demos/WelcomeDemo.vue'

export default {
  name: 'WelcomeStep',
  components: { WelcomeDemo },
  props: {
    langLabel: { type: String, default: '' },
    themeLabel: { type: String, default: '' }
  },
  computed: {
    minis () {
      return [
        {
          icon: 'globe',
          title: this.$t('obWelcomeLang'),
          text: this.langLabel || this.$t('obWelcomeLangD'),
          action: 'lang',
          aria: this.$t('language') + '：' + (this.langLabel || this.$t('obWelcomeLangD'))
        },
        {
          icon: 'sun',
          title: this.$t('obWelcomeTheme'),
          text: this.themeLabel || this.$t('obWelcomeThemeD'),
          action: 'theme',
          aria: this.$t('appearance') + '：' + (this.themeLabel || this.$t('obWelcomeThemeD'))
        },
        { icon: 'box', title: this.$t('obWelcomeMulti'), text: this.$t('obWelcomeMultiD') }
      ]
    }
  },
  methods: {
    onMini (m) {
      if (m.action === 'lang') { this.$emit('cycle-lang') }
      if (m.action === 'theme') { this.$emit('cycle-theme') }
    }
  }
}
</script>

<style scoped lang="scss">
// 断点统一取 styles/_bp.scss
@import "../../styles/bp";

.ob-tagline {
  margin: 0;
  max-width: 34ch;
  font-size: var(--is-fs-lg);
  font-weight: var(--is-fw-semi);
  line-height: 1.5;
  color: var(--is-text-2);
}

.ob-mini {
  list-style: none;
  margin: var(--is-s-3) 0 0;
  padding: 0;
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--is-s-3);
}

.ob-mini__item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--is-s-1);
  padding: var(--is-s-4) var(--is-s-3);
  min-width: 0;
  border-radius: var(--is-r-md);
  border: 1px solid var(--is-border);
  background: var(--is-card);
  transition: border-color var(--is-dur-fast) var(--is-ease-std),
    background-color var(--is-dur-fast) var(--is-ease-std),
    transform var(--is-dur-base) var(--is-ease-out);
}

/* 整卡一起抬：图标+标题+说明作为一个整体动，不做局部动画。
   只有可点卡片（语言 / 主题）才有 hover / active，第三张是静态说明卡。 */
.ob-mini__item.is-action { cursor: pointer; }

.ob-mini__item.is-action:hover {
  border-color: var(--is-border-hi);
  background: var(--is-elevated);
  transform: translateY(-2px);
}

.ob-mini__item.is-action:active { transform: translateY(0) scale(0.99); }

.ob-mini__ico {
  display: flex;
  color: var(--is-accent);
  margin-bottom: var(--is-s-1);
}

.ob-mini__t {
  font-size: var(--is-fs-md);
  font-weight: var(--is-fw-semi);
  color: var(--is-text);
}

.ob-mini__d {
  font-size: var(--is-fs-xs);
  line-height: 1.5;
  color: var(--is-text-3);
  text-align: center;
  /* 面板拉宽后三列各 ~270px，长文案（英文）仍会折行；这里按词换行而非撑破网格 */
  overflow-wrap: anywhere;
}

/* 窄屏降档（含 CEP 面板）：**不再把三枚能力卡改成单列**。
   单列会让这一屏凭空长高约 200px（卡片从 1 行变 3 行），正是「引导内容偏高、
   得上下滚动」的主因。这里改成三列紧凑版：卡片内距收紧、字号降一档，
   实测 429×411 面板下该块由 312px 降到 96px。 */
@media (max-width: $bp-compact) {
  .ob-tagline { font-size: var(--is-fs-md); max-width: none; }

  .ob-mini {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--is-s-2);
    margin-top: var(--is-s-2);
  }

  .ob-mini__item { padding: var(--is-s-3) var(--is-s-2); }

  .ob-mini__ico { margin-bottom: 0; }

  .ob-mini__t { font-size: var(--is-fs-sm); }

  .ob-mini__d { font-size: var(--is-fs-xs); line-height: 1.35; }
}

/* 短视口（AE 面板 320–480 高）：与外壳保持同一高度断点。
   能力卡内距、卡间距各让一档，标题再降一档，三列布局保持不变。 */
@media (max-height: $bp-short) {
  .ob-tagline { font-size: var(--is-fs-sm); }

  .ob-mini {
    margin-top: var(--is-s-1);
    gap: 6px;
  }

  .ob-mini__item { padding: var(--is-s-2) 6px; }

  .ob-mini__t { font-size: var(--is-fs-xs); }

  .ob-mini__d { line-height: 1.3; }
}

@media (prefers-reduced-motion: reduce) {
  .ob-mini__item {
    transition: border-color var(--is-dur-fast) var(--is-ease-std),
      background-color var(--is-dur-fast) var(--is-ease-std);
  }

  .ob-mini__item.is-action:hover { transform: none; }
}
</style>
