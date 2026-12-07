<template>
  <!-- Settings > Language: the interface language (src/i18n). The choice is stored; ?lang= overrides it for one page view. -->
  <section class="settings-section cprs-language" data-settings-section="language">
    <h3 class="section-header" @click="open = !open">
      <span class="expand-icon" :class="{ collapsed: !open }">&#x25BC;</span>
      {{ t('settings.language.title') }}<span v-if="inOther" lang="en" class="cprs-en"> / {{ EN_TITLE }}</span>
    </h3>
    <div v-show="open" class="section-body">
      <div class="setting-group">
        <label for="cprs-language-select">{{ t('settings.language.label') }}<span v-if="inOther" lang="en" class="cprs-en"> / {{ EN_LABEL }}</span></label>
        <select id="cprs-language-select" :value="language" :disabled="busy" :aria-label="inOther ? EN_LABEL : undefined" @change="choose(($event.target as HTMLSelectElement).value)">
          <option v-for="l in LANGUAGES" :key="l.code" :value="l.code" :lang="l.code">{{ optionText(l) }}</option>
          <option v-if="language === 'xx'" value="xx">Pseudo-language (QA)</option>
        </select>
      </div>
      <p v-if="inOther" lang="en" class="cprs-hint cprs-revert">{{ EN_REVERT }}</p>
      <p class="cprs-hint">{{ t('settings.language.help') }}</p>
      <p v-if="failed" class="cprs-error" role="alert">{{ t('settings.language.failed') }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { LANGUAGES, language, setLanguage, t } from './index'
import type { Language } from './index'

// The English words next to the translated ones are written here on purpose and are not in the catalogues: whatever language is
// chosen, the way back to English must stay readable. The picker lists every language by its own name with the English name beside it.
const EN_TITLE = 'Language'
const EN_LABEL = 'Interface language'
const EN_REVERT = 'To go back to English, choose English in this list. Adding ?lang=en to the address also shows the page in English.'
const inOther = computed(() => language.value !== 'en')
const optionText = (l: Language): string => (l.native === l.english ? l.native : `${l.native} (${l.english})`)

const open = ref(true)
const busy = ref(false)
const failed = ref(false)

async function choose(code: string) {
  busy.value = true
  failed.value = false
  const ok = await setLanguage(code, { persist: true })
  failed.value = !ok
  busy.value = false
}
</script>

<style scoped>
.cprs-hint { margin: 4px 0 12px; opacity: .8; font-size: 12px; }
.cprs-en { opacity: .75; font-weight: normal; }
.cprs-revert { opacity: 1; font-weight: 600; }
.cprs-error { color: var(--vscode-errorForeground, #c00); font-size: 12px; }
</style>
