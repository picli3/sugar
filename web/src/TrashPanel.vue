<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { ArrowPathIcon, CubeIcon, PhotoIcon, RectangleGroupIcon, TrashIcon } from '@heroicons/vue/24/outline'
import { sessionRequest } from './sessionRequest'
import { messages } from './i18n'
import HelpLinks from './HelpLinks.vue'
import TextField from './TextField.vue'

type Kind = 'project' | 'block' | 'image'
type Item = { kind: Kind; id: string; name: string; scope: string | null; owner: string | null; deleted_at: string; purgeable: boolean; purge_after: string; retentionDays: number }
const props = defineProps<{ language: 'es' | 'en'; admin: boolean }>()
const emit = defineEmits<{ changed: [kind: Kind] }>()
const items = ref<Item[]>([]), cursor = ref<string | null>(null), busy = ref(false), error = ref(''), notice = ref('')
const confirming = ref<string | null>(null), confirmText = ref('')
const status = ref<HTMLElement>()
const t = (key: string, values: Record<string, string | number> = {}) => Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), (messages[props.language] as Record<string, string>)[key] || key)
const icons = { project: RectangleGroupIcon, block: CubeIcon, image: PhotoIcon }
const date = (value: string) => new Date(value).toLocaleString(props.language, { dateStyle: 'medium', timeStyle: 'short' })
let generation = 0

async function call(path: string, method = 'GET', body?: unknown) {
  const response = await sessionRequest(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw Error(result.error || t('trashFailed'))
  return result
}
async function load(more = false) {
  const current = ++generation
  busy.value = true; error.value = ''
  if (!more) notice.value = ''
  try {
    const page = await call('/api/trash' + (more && cursor.value ? '?cursor=' + encodeURIComponent(cursor.value) : ''))
    if (current !== generation) return
    items.value = more ? [...items.value, ...page.items] : page.items
    cursor.value = page.nextCursor
  } catch (e) { if (current === generation) error.value = e instanceof Error ? e.message : t('trashFailed') }
  finally { if (current === generation) busy.value = false }
}
async function act(item: Item, action: 'restore' | 'purge') {
  if (busy.value) return
  busy.value = true; error.value = ''; notice.value = ''
  try {
    if (action === 'restore') await call(`/api/trash/${item.kind}/${item.id}/restore`, 'POST')
    else await call(`/api/trash/${item.kind}/${item.id}`, 'DELETE', { confirm: confirmText.value })
    items.value = items.value.filter(entry => entry.id !== item.id)
    confirming.value = null; confirmText.value = ''
    notice.value = t(action === 'restore' ? 'trashRestored' : 'trashPurged', { name: item.name })
    emit('changed', item.kind)
    // The row and its buttons are gone, so the result takes the focus.
    nextTick(() => status.value?.focus())
  } catch (e) { error.value = e instanceof Error ? e.message : t('trashFailed') }
  finally { busy.value = false }
}
function startPurge(item: Item) { confirming.value = item.id; confirmText.value = '' }
async function cancelPurge(item: Item) {
  confirming.value = null
  await nextTick()
  document.getElementById('purge-' + item.id)?.focus()
}
onMounted(() => load())
onUnmounted(() => { generation++ })
</script>

<template>
  <section class="trash-page sugar-ui" :aria-busy="busy">
    <header>
      <div>
        <div class="eyebrow">{{ t('trashEyebrow') }}</div>
        <h1 class="font-display mt-1.5 text-3xl font-bold tracking-tight">{{ t('trash') }}</h1>
        <HelpLinks :topics="['trash', 'lifecycle']" :language="language" />
      </div>
      <UButton color="neutral" variant="outline" class="min-h-11" :aria-disabled="busy" @click="busy || load()">
        <ArrowPathIcon class="size-5" aria-hidden="true" />{{ t('trashReload') }}
      </UButton>
    </header>
    <p class="hint">{{ t('trashHint', { days: 30 }) }}</p>
    <p v-if="error" class="message error" role="alert">{{ error }}</p>
    <p ref="status" class="trash-status" role="status" tabindex="-1">
      <strong v-if="notice">{{ notice }}</strong>
      <span>{{ busy ? t('collectionLoading') : t('trashLoaded', { count: items.length }) }}</span>
    </p>
    <div v-if="!items.length && !busy && !error" class="content-card trash-empty">
      <TrashIcon class="size-10 text-primary" aria-hidden="true" /><h2>{{ t('trashEmpty') }}</h2>
    </div>
    <ul v-if="items.length" class="trash-list">
      <li v-for="item in items" :key="item.kind + item.id" class="content-card trash-item">
        <component :is="icons[item.kind]" class="trash-icon" aria-hidden="true" />
        <div class="trash-text">
          <strong>{{ item.name }}</strong>
          <small>{{ t('trashKind_' + item.kind) }}<template v-if="item.scope === 'catalog'"> · {{ t('libraryCatalog') }}</template><template v-if="admin && item.owner"> · {{ item.owner }}</template></small>
          <small>{{ t('trashDeletedAt', { date: date(item.deleted_at) }) }}</small>
          <small>{{ item.purgeable ? t('trashPurgeable') : t('trashPurgeAfter', { date: date(item.purge_after) }) }}</small>
        </div>
        <div v-if="confirming !== item.id" class="trash-actions">
          <UButton variant="soft" class="min-h-11" :aria-disabled="busy" :aria-label="t('trashRestore') + ' · ' + item.name"
            @click="act(item, 'restore')">{{ t('trashRestore') }}</UButton>
          <UButton v-if="item.purgeable" :id="'purge-' + item.id" variant="ghost" color="error" class="min-h-11"
            :aria-disabled="busy" :aria-label="t('trashPurge') + ' · ' + item.name"
            @click="busy || startPurge(item)">{{ t('trashPurge') }}</UButton>
        </div>
        <form v-else class="trash-confirm" @submit.prevent="act(item, 'purge')" @keydown.esc="cancelPurge(item)">
          <TextField v-model="confirmText" autofocus
            :label="t('trashPurgeConfirm', { name: item.name })" autocomplete="off" autocapitalize="off" spellcheck="false" />
          <div class="trash-actions">
            <UButton type="submit" color="error" variant="outline" class="min-h-11" :disabled="busy || confirmText !== item.name">{{ t('trashPurge') }}</UButton>
            <UButton color="neutral" variant="outline" class="min-h-11" @click="cancelPurge(item)">{{ t('cancel') }}</UButton>
          </div>
        </form>
      </li>
    </ul>
    <div v-if="cursor" class="mt-5 flex justify-center">
      <UButton color="neutral" variant="outline" class="min-h-11" :aria-disabled="busy" @click="busy || load(true)">{{ t('trashLoadMore') }}</UButton>
    </div>
  </section>
</template>

<style scoped>
.trash-page { width: min(100%, 1280px); margin-inline: auto; padding: clamp(16px, 3.5vw, 44px); container: trash / inline-size; }
.trash-page > header { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
.trash-page > .hint { max-width: 80ch; font-size: 14px; }
.trash-page > .message { margin-top: 16px; font-size: 14px; overflow-wrap: anywhere; }
.trash-status { display: grid; gap: 4px; margin-block: 20px 12px; color: var(--muted); font-size: 14px; overflow-wrap: anywhere; }
.trash-status:focus { outline: none; }
.trash-status strong { color: var(--accent); }
.trash-page .content-card { margin: 0; padding: 16px; }
.trash-page .trash-empty { display: grid; justify-items: center; padding-block: 56px; text-align: center; }
.trash-empty h2 { margin: 12px 0 0; }
.trash-list { display: grid; gap: 12px; margin: 0; padding: 0; list-style: none; }
.trash-item { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 12px 16px; }
.trash-icon { width: 24px; height: 24px; color: var(--accent); }
.trash-text { display: grid; gap: 3px; min-width: 0; overflow-wrap: anywhere; }
.trash-text strong { font-size: 15px; }
.trash-text small { color: var(--muted); font-size: 13px; }
.trash-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.trash-confirm { display: grid; grid-column: 1 / -1; gap: 12px; min-width: 0; overflow-wrap: anywhere; }
@container trash (max-width: 700px) {
  .trash-item { grid-template-columns: auto minmax(0, 1fr); align-items: start; }
  .trash-item > .trash-actions { grid-column: 1 / -1; }
  .trash-item > .trash-actions > * { flex: 1 1 auto; justify-content: center; }
}
</style>
