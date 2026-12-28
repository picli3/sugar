<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { sessionRequest } from './sessionRequest'
import { formatQuota } from './quota'
import UButton from '@nuxt/ui/components/Button.vue'
import QuotaMeter from './QuotaMeter.vue'
import TextField from './TextField.vue'
import { messages } from './i18n'

const props = defineProps<{ language: 'es' | 'en' }>()
const fields = ['platformBytes','aiBytes','userAiBytes','syncBytes','projectSyncBytes','categoryBytes','configBytes'] as const
const caps = { ai: 'aiBytes', sync: 'syncBytes', categories: 'categoryBytes', config: 'configBytes' } as const
type Field = typeof fields[number]
type Config = Record<Field, number> & { version: number; usage: Record<string, string> }
const savedLimits = ref<Config | null>(null)
const config = ref<Config | null>(null), busy = ref(false), error = ref(''), saved = ref(false)
const t = (key: string) => (messages[props.language] as Record<string, string>)[key] || key
let generation = 0
async function load(method = 'GET', body?: unknown) {
  const current = ++generation
  busy.value = true; error.value = ''; saved.value = false
  try {
    const response = await sessionRequest('/api/total-storage', { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const result = await response.json()
    if (!response.ok) throw Error(result.error || t('totalStorageFailed'))
    if (current === generation) {
      savedLimits.value = { ...result }
      config.value = result
      saved.value = method === 'PUT'
    }
  } catch (e) { if (current === generation) error.value = e instanceof Error ? e.message : t('totalStorageFailed') }
  finally { if (current === generation) busy.value = false }
}
async function save() {
  if (!config.value || busy.value) return
  await load('PUT', { ...Object.fromEntries(fields.map(key => [key, config.value![key]])), expectedVersion: config.value.version })
}
onMounted(() => load())
onUnmounted(() => { generation++ })
</script>

<template>
  <section class="content-card sugar-ui">
    <h2>{{ t('totalStorageTitle') }}</h2><p class="hint">{{ t('totalStorageHint') }}</p>
    <p v-if="error" class="message error" role="alert">{{ error }}</p><p v-if="saved" role="status">{{ t('totalStorageSaved') }}</p>
    <template v-if="config">
      <QuotaMeter :label="t('totalStorageUsage_total')" :used="config.usage.total"
        :total="savedLimits?.platformBytes" :language="language" bytes />
      <div class="quota-grid">
        <QuotaMeter v-for="(field, key) in caps" :key="key" :label="t('totalStorageUsage_' + key)"
          :used="config.usage[key]" :total="savedLimits?.[field]" :language="language" bytes />
      </div>
      <p class="hint" v-for="key in ['images','documents']" :key="key">
        {{ t('totalStorageUsage_' + key) }} · {{ formatQuota(config.usage[key], language, true) }}
      </p>
      <form @submit.prevent="save"><fieldset :disabled="busy" class="form-stack"><TextField v-for="key in fields" :key="key" v-model="config[key]" :label="t('totalStorage_' + key)" type="number" min="0" max="10000000000000" step="1" required /><UButton type="submit" class="min-h-11">{{ t('saveSettings') }}</UButton></fieldset></form>
    </template>
    <UButton color="neutral" variant="outline" class="mt-3 min-h-11" :disabled="busy" @click="load()">{{ t('imageStorageReload') }}</UButton>
  </section>
</template>
