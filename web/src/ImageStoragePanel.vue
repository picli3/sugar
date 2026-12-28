<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { sessionRequest } from './sessionRequest'
import UButton from '@nuxt/ui/components/Button.vue'
import QuotaMeter from './QuotaMeter.vue'
import TextField from './TextField.vue'
import { messages } from './i18n'
const props = defineProps<{ language: 'es' | 'en'; admin?: boolean; refreshKey?: number }>()
type Usage = { files: string; bytes: string }
type Config = { userFiles: number; userBytes: number; platformFiles: number; platformBytes: number; version: number; usage: Usage; limits?: { userFiles: number; userBytes: number } }
const savedLimits = ref<Config | null>(null)
const config = ref<Config | null>(null), busy = ref(false), error = ref(''), saved = ref(false)
let generation = 0
const fields = ['userFiles', 'userBytes', 'platformFiles', 'platformBytes'] as const
const t = (key: string) => (messages[props.language] as Record<string, string>)[key] || key
const cap = computed(() => props.admin ? { files: savedLimits.value?.platformFiles, bytes: savedLimits.value?.platformBytes } : { files: config.value?.limits?.userFiles, bytes: config.value?.limits?.userBytes })
async function load(method = 'GET', body?: unknown) {
  const current = ++generation
  busy.value = true; error.value = ''; saved.value = false
  try {
    const response = await sessionRequest(props.admin ? '/api/image-storage' : '/api/me/image-storage', { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const result = await response.json()
    if (!response.ok) throw Error(result.error || t('imageStorageFailed'))
    if (current === generation) {
      savedLimits.value = { ...result }
      config.value = result
      saved.value = method === 'PUT'
    }
  } catch (e) { if (current === generation) error.value = e instanceof Error ? e.message : t('imageStorageFailed') }
  finally { if (current === generation) busy.value = false }
}
async function save() {
  if (!props.admin || !config.value || busy.value) return
  await load('PUT', { ...Object.fromEntries(fields.map(key => [key, config.value![key]])), expectedVersion: config.value.version })
}
watch(() => props.refreshKey, () => load())
onMounted(() => load())
onUnmounted(() => { generation++ })
</script>

<template>
  <section class="content-card sugar-ui image-storage-panel">
    <h2>{{ t(admin ? 'imageStorageTitle' : 'imageStorageUsage') }}</h2>
    <p class="hint">{{ t('imageStorageHint') }}</p>
    <p v-if="admin" class="hint">{{ t('imageStorageAdminHint') }}</p>
    <p v-if="error" class="message error" role="alert">{{ error }}</p><p v-if="saved" role="status">{{ t('imageStorageSaved') }}</p>
    <div v-if="config" class="quota-grid">
      <QuotaMeter :label="t('imageStorageFiles')" :used="config.usage.files" :total="cap.files" :language="language" />
      <QuotaMeter :label="t('quotaSpace')" :used="config.usage.bytes" :total="cap.bytes" :language="language" bytes />
    </div>
    <form v-if="admin && config" @submit.prevent="save"><fieldset :disabled="busy" class="form-stack"><TextField v-for="key in fields" :key="key" v-model="config[key]" :label="t('imageStorage_' + key)" type="number" min="0" step="1" required /><UButton type="submit" class="min-h-11">{{ t('saveSettings') }}</UButton></fieldset></form>
    <UButton color="neutral" variant="outline" class="mt-3 min-h-11" :disabled="busy" @click="load()">{{ t('imageStorageReload') }}</UButton>
  </section>
</template>
