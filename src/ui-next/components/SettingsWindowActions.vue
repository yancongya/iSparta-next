<template>
  <div class="setwin-actions" role="group">
    <button
      type="button"
      class="setwin-actions__button"
      :class="{ 'is-active': allInOne }"
      :disabled="busy"
      :title="allInOne ? $t('toTabbed') : $t('toAllInOne')"
      :aria-label="allInOne ? $t('toTabbed') : $t('toAllInOne')"
      @click="$emit('toggle')"
    ><is-icon :name="allInOne ? 'grid' : 'list'" size="sm" /></button>
  </div>
</template>

<script>
export default {
  name: 'SettingsWindowActions',
  props: {
    allInOne: { type: Boolean, default: false },
    busy: { type: Boolean, default: false }
  }
}
</script>

<style lang="scss" scoped>
.setwin-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--is-s-1);
  flex: none;
  margin-left: auto;
  padding-left: var(--is-s-2);
  border-left: 1px solid var(--is-divider);
}
.setwin-actions__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--is-r-sm);
  background: transparent;
  color: var(--is-text-3);
  cursor: pointer;
  transition: color var(--is-dur-fast) var(--is-ease-std), background-color var(--is-dur-fast) var(--is-ease-std);
  &:hover, &:focus-visible, &.is-active {
    color: var(--is-accent);
    background: var(--is-accent-soft);
  }
  &:focus-visible { outline: 1px solid var(--is-accent); outline-offset: -2px; }
  &:disabled { opacity: .45; cursor: default; }
}
@media (prefers-reduced-motion: reduce) {
  .setwin-actions__button { transition: none; }
}
</style>
