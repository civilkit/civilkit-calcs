<template>
  <!-- Settings > Number format: how numbers are shown and typed (number-format.ts, docs/localisation.md). -->
  <section class="settings-section cprs-numfmt">
    <h3 class="section-header" @click="open = !open">
      <span class="expand-icon" :class="{ collapsed: !open }">&#x25BC;</span>
      {{ t('settings.numberFormat.title') }}
    </h3>
    <div v-show="open" class="section-body">
      <p class="cprs-hint">
        {{ t('settings.numberFormat.intro') }}
      </p>
      <div class="setting-group">
        <label for="cprs-numfmt-choice">{{ t('settings.numberFormat.label') }}</label>
        <select id="cprs-numfmt-choice" v-model="choice" aria-describedby="cprs-numfmt-example" @change="save">
          <option value="auto">{{ t('settings.numberFormat.auto', { name: autoName }) }}</option>
          <option value="point">{{ t('settings.numberFormat.point') }}</option>
          <option value="comma">{{ t('settings.numberFormat.comma') }}</option>
          <option value="space">{{ t('settings.numberFormat.space') }}</option>
        </select>
      </div>
      <div class="setting-group">
        <label for="cprs-numfmt-group">
          <input id="cprs-numfmt-group" v-model="grouping" type="checkbox" @change="save" />
          {{ t('settings.numberFormat.group') }}
        </label>
      </div>
      <p id="cprs-numfmt-example" class="cprs-example" aria-live="polite">
        {{ t('settings.numberFormat.example') }} <span class="cprs-sample">{{ example }}</span>
      </p>
      <p v-if="overridden" class="cprs-hint cprs-override">
        {{ t('settings.numberFormat.override') }}
      </p>
      <p class="cprs-hint">
        {{ t('settings.numberFormat.inputHint') }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { t } from '../i18n'
import {
  formatForLocale, languageNow, onNumberFormatChanged, resolve, sample, setSetting, storedSetting, urlOverride,
  type NumberFormatChoice,
} from './number-format'

const open = ref(true)
const stored = storedSetting()
const choice = ref<NumberFormatChoice>(stored.choice)
const grouping = ref(stored.grouping)
const overridden = urlOverride() !== null

const autoName = computed(() => {
  switch (formatForLocale(languageNow())) {
    case 'comma': return t('settings.numberFormat.nameComma')
    case 'space': return t('settings.numberFormat.nameSpace')
    default: return t('settings.numberFormat.namePoint')
  }
})
const example = computed(() => {
  const o = urlOverride()
  return sample(resolve(o?.choice ?? choice.value), o?.grouping ?? grouping.value)
})

function save() {
  setSetting({ choice: choice.value, grouping: grouping.value })
}

const off = onNumberFormatChanged(() => {
  const s = storedSetting()
  choice.value = s.choice
  grouping.value = s.grouping
})
onBeforeUnmount(off)
</script>

<style scoped>
.cprs-numfmt { margin-bottom: 14px; }
.cprs-hint { margin: 0 0 8px; opacity: .8; font-size: 12px; }
.cprs-example { margin: 4px 0 8px; font-size: 13px; }
.cprs-sample { font-family: var(--vscode-editor-font-family, monospace); font-weight: 600; }
.cprs-override { color: var(--vscode-editorWarning-foreground, #b58900); opacity: 1; }
</style>
