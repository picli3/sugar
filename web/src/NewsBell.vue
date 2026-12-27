<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { BellIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import NewsArticle from './NewsArticle.vue'
import HelpLinks from './HelpLinks.vue'
import { labels, newsApi, newsLabels, topics, type NewsPost } from './news'

const props = defineProps<{ language: 'es' | 'en' }>()
const text = computed(() => newsLabels[props.language])
const panel = ref<HTMLDialogElement>()
const status = ref({ unread: 0, snapshot: '' })
const items = ref<NewsPost[]>([]), selected = ref<NewsPost>()
const topic = ref(''), next = ref(''), failed = ref(''), busy = ref(false), full = ref(false)
let countVersion = 0, previousScroll = 0
async function refresh() {
  const version = ++countVersion
  const result = await newsApi('news/count')
  if (version === countVersion) status.value = result
}
function update() { void refresh().catch(() => {}) }
async function run(task: () => Promise<void>) {
  busy.value = true
  failed.value = ''
  try { await task() }
  catch (e) { failed.value = e instanceof Error ? e.message : labels[props.language].failed }
  finally { busy.value = false }
}
async function list(append = false) {
  const query = new URLSearchParams({ topic: topic.value })
  if (append) query.set('before', next.value)
  const result = await newsApi('news?' + query)
  items.value = append ? [...items.value, ...result.items] : result.items
  next.value = result.next
}
async function read(id: string) {
  const detail = await newsApi('news/' + id)
  previousScroll = panel.value?.scrollTop || 0
  selected.value = detail
  panel.value?.scrollTo(0, 0)
  countVersion++
  status.value = await newsApi('news/read', 'POST', { id })
  const item = items.value.find(row => row.id === id)
  if (item) item.unread = false
}
async function back() {
  selected.value = undefined
  await nextTick()
  panel.value?.scrollTo(0, previousScroll)
}
function open(id?: string) {
  if (busy.value) return
  selected.value = undefined
  full.value = !!id
  topic.value = ''
  items.value = []
  next.value = ''
  panel.value?.showModal()
  panel.value?.scrollTo(0, 0)
  void run(async () => {
    await Promise.all([refresh(), list()])
    if (id) await read(id)
  })
}
function markAll() {
  void run(async () => {
    countVersion++
    status.value = await newsApi('news/read', 'POST', { snapshot: status.value.snapshot })
    items.value.forEach(item => { item.unread = false })
    if (status.value.unread) await list()
  })
}
function deepLink() {
  const id = /^#news=([0-9a-f-]{36})$/.exec(location.hash)?.[1]
  if (!id) return false
  history.replaceState(null, '', location.pathname + location.search)
  open(id)
  return true
}
onMounted(() => {
  if (!deepLink()) update()
  window.addEventListener('sugar:news', update)
  window.addEventListener('hashchange', deepLink)
})
onUnmounted(() => {
  window.removeEventListener('sugar:news', update)
  window.removeEventListener('hashchange', deepLink)
})
</script>
<template>
  <button class="news-bell" type="button" :aria-label="text.title + ' · ' + text.unread + ' ' + status.unread"
    aria-haspopup="dialog" :title="text.title" @click="open()">
    <BellIcon class="size-6" aria-hidden="true" />
    <span v-if="status.unread">{{ status.unread > 99 ? '99+' : status.unread }}</span>
  </button>
  <dialog ref="panel" class="news-panel" aria-labelledby="news-title" :class="{ expanded: full || selected }">
    <header>
      <h2 id="news-title">{{ text.title }}</h2>
      <button class="secondary" :aria-label="text.close" @click="panel?.close()"><XMarkIcon class="size-5" /></button>
    </header>
    <template v-if="selected">
      <button class="link-button" :disabled="busy" @click="back">← {{ text.back }}</button>
      <NewsArticle :content="selected.content" :language="language" :date="selected.published_at" />
    </template>
    <template v-else>
      <div class="header-actions">
        <select v-if="full" v-model="topic" :aria-label="text.topic" :disabled="busy" @change="run(() => list())">
          <option value="">{{ text.all }}</option>
          <option v-for="key in topics" :key="key" :value="key">{{ labels[language][key] }}</option>
        </select>
        <button v-if="status.unread" class="link-button" :disabled="busy" @click="markAll">{{ text.mark }}</button>
      </div>
      <p v-if="!items.length && !busy && !failed" class="hint">{{ text.empty }}</p>
      <button v-for="item in full ? items : items.slice(0, 4)" :key="item.id" class="news-entry"
        :disabled="busy" @click="run(() => read(item.id))">
        <small>{{ labels[language][item.content.topic] }} · {{ new Date(item.published_at!).toLocaleDateString(language) }}
          <b v-if="item.unread">● {{ text.unread }}</b>
        </small>
        <strong>{{ item.content.title }}</strong>
        <span>{{ item.content.summary }}</span>
      </button>
      <button v-if="!full" class="secondary wide" @click="full = true">{{ text.history }}</button>
      <button v-else-if="next" class="secondary wide" :disabled="busy" @click="run(() => list(true))">{{ text.more }}</button>
      <HelpLinks :topics="['news']" :language="language" />
    </template>
    <p v-if="busy" role="status">…</p>
    <div v-if="failed" role="alert" class="message error">{{ failed }} <button @click="open()">{{ text.retry }}</button></div>
  </dialog>
</template>
<style scoped>
.news-bell { position: relative; flex: none; display: grid; place-items: center; width: 44px; height: 44px; color: var(--text); border-radius: 12px; }
.news-bell:hover { background: var(--surface2); }
.news-bell span { position: absolute; right: -2px; top: 0; background: var(--accent); color: var(--surface); border-radius: 12px; font: bold 12px/19px sans-serif; min-width: 19px; padding-inline: 4px; }
.news-panel { margin: 76px 16px auto auto; width: min(430px, 100vw - 32px); max-height: calc(100dvh - 92px); overscroll-behavior: contain; overflow: auto; padding: 0 20px 20px; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 16px; }
.news-panel.expanded { width: min(720px, 100vw - 32px); margin: auto; max-height: 92dvh; }
.news-panel::backdrop { background: #0007; }
.news-panel header { position: sticky; top: 0; background: var(--surface); padding: 12px 0; display: flex; justify-content: space-between; align-items: center; }
.news-panel h2 { font: bold 22px 'Inter'; }
.news-panel :is(button, select) { min-height: 44px; white-space: normal; font-size: 14px; max-width: 100%; }
.news-entry { display: grid; width: 100%; text-align: left; gap: 6px; padding-block: 16px; border-top: 1px solid var(--border); overflow-wrap: anywhere; }
.news-entry small, .news-entry span { color: var(--muted); }
.news-entry b, .news-entry:hover { color: var(--accent); }
.news-panel .wide { margin-top: 14px; }
</style>
