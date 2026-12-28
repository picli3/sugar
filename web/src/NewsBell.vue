<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { BellIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import NewsArticle from './NewsArticle.vue'
import ProjectNotices from './ProjectNotices.vue'
import HelpLinks from './HelpLinks.vue'
import { labels, newsApi, newsLabels, topics, type NewsPost } from './news'
import { badge, bellLabel, initialTab, noticeLabels, tabFromKey, type BellTab } from './notices'

const props = defineProps<{ language: 'es' | 'en' }>()
const emit = defineEmits<{ openProject: [id: string] }>()
const text = computed(() => newsLabels[props.language]), bell = computed(() => noticeLabels[props.language])
const panel = ref<HTMLDialogElement>(), tabs = ref<HTMLElement>()
const tab = ref<BellTab>('projects'), shown = ref(false)
const status = ref({ unread: 0, snapshot: '' }), projectUnread = ref(0)
const counts = computed(() => ({ projects: projectUnread.value, news: status.value.unread }))
const total = computed(() => counts.value.projects + counts.value.news)
const items = ref<NewsPost[]>([]), selected = ref<NewsPost>()
const topic = ref(''), next = ref(''), failed = ref(''), busy = ref(false), full = ref(false)
// A reading confirmed by the server wins over any count requested before it.
let countVersion = 0, projectVersion = 0, previousScroll = 0, timer = 0
async function refresh() {
  const version = ++countVersion
  const result = await newsApi('news/count')
  if (version === countVersion) status.value = result
}
async function refreshProjects() {
  const version = ++projectVersion
  const { unread } = await newsApi('notices/count')
  if (version === projectVersion) projectUnread.value = unread
}
function projectsRead(unread: number) {
  projectVersion++
  projectUnread.value = unread
}
// Independent requests: a failure in one tab leaves the other counter working.
function update() {
  void refresh().catch(() => {})
  void refreshProjects().catch(() => {})
}
function updateVisible() { if (!document.hidden) update() }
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
function select(value: BellTab, id?: string) {
  tab.value = value
  selected.value = undefined
  full.value = !!id
  failed.value = ''
  panel.value?.scrollTo(0, 0)
  if (value === 'projects') return
  topic.value = ''
  items.value = []
  next.value = ''
  void run(async () => {
    await Promise.all([refresh(), list()])
    if (id) await read(id)
  })
}
function open(id?: string) {
  if (busy.value) return
  shown.value = true
  if (!panel.value?.open) panel.value?.showModal()
  select(id ? 'news' : initialTab(counts.value), id)
  if (!id) update()
}
async function onTabKey(event: KeyboardEvent) {
  const target = tabFromKey(tab.value, event.key)
  if (!target || busy.value) return
  event.preventDefault()
  if (target !== tab.value) select(target)
  await nextTick()
  tabs.value?.querySelector<HTMLElement>('[aria-selected=true]')?.focus()
}
function openProject(id: string) {
  panel.value?.close()
  emit('openProject', id)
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
  if (deepLink()) void refreshProjects().catch(() => {})
  else update()
  timer = window.setInterval(updateVisible, 60000)
  document.addEventListener('visibilitychange', updateVisible)
  window.addEventListener('sugar:news', update)
  window.addEventListener('hashchange', deepLink)
})
onUnmounted(() => {
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', updateVisible)
  window.removeEventListener('sugar:news', update)
  window.removeEventListener('hashchange', deepLink)
})
</script>
<template>
  <button class="news-bell" type="button" :aria-label="bellLabel(total, language)"
    aria-haspopup="dialog" :title="bell.title" @click="open()">
    <BellIcon class="size-6" aria-hidden="true" />
    <span v-if="total" aria-hidden="true">{{ badge(total) }}</span>
  </button>
  <dialog ref="panel" class="news-panel" aria-labelledby="news-title" :class="{ expanded: tab === 'news' && (full || selected) }" @close="shown = false">
    <header>
      <h2 id="news-title">{{ bell.title }}</h2>
      <button class="secondary" :aria-label="text.close" @click="panel?.close()"><XMarkIcon class="size-5" /></button>
    </header>
    <div ref="tabs" class="bell-tabs" role="tablist" :aria-label="bell.title" @keydown="onTabKey">
      <button v-for="key in (['projects', 'news'] as const)" :id="'bell-tab-' + key" :key="key" type="button" role="tab"
        :aria-selected="tab === key" aria-controls="bell-panel" :tabindex="tab === key ? 0 : -1" :disabled="busy && tab !== key" @click="tab === key || select(key)">
        {{ bell[key] }}<span v-if="counts[key]" class="bell-count">{{ badge(counts[key]) }}<span class="sr-only"> {{ bell.unread }}</span></span>
      </button>
    </div>
    <div id="bell-panel" role="tabpanel" :aria-labelledby="'bell-tab-' + tab">
      <ProjectNotices v-if="shown && tab === 'projects'" :language="language" @unread="projectsRead" @open="openProject" />
      <template v-if="tab === 'news'">
        <template v-if="selected">
          <button class="link-button" :disabled="busy" @click="back">← {{ text.back }}</button>
          <NewsArticle :content="selected.content" :language="language" :date="selected.published_at" />
        </template>
        <template v-else>
          <div class="news-tools">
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
        <div v-if="failed" role="alert" class="message error">{{ failed }} <button @click="select('news')">{{ text.retry }}</button></div>
      </template>
    </div>
  </dialog>
</template>
<style scoped>
.news-bell { position: relative; flex: none; display: grid; place-items: center; width: 44px; height: 44px; color: var(--text); border-radius: 12px; }
.news-bell:hover { background: var(--surface2); }
.news-bell span { position: absolute; right: -2px; top: 0; background: var(--accent); color: var(--surface); border-radius: 12px; font: bold 12px/19px sans-serif; min-width: 19px; padding-inline: 4px; }
.news-panel { margin: 76px 16px auto auto; width: min(430px, 100vw - 32px); max-height: calc(100dvh - 92px); overscroll-behavior: contain; overflow: auto; padding: 0 20px 20px; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 16px; }
.news-panel.expanded { width: min(720px, 100vw - 32px); margin: auto; max-height: 92dvh; }
.news-panel::backdrop { background: #0007; }
.news-panel header { position: sticky; top: 0; z-index: 1; background: var(--surface); padding: 12px 0; display: flex; justify-content: space-between; align-items: center; }
.news-panel h2 { font: bold 22px 'Inter'; }
.news-panel :deep(:is(button, select)) { min-height: 44px; white-space: normal; font-size: 14px; max-width: 100%; }
.bell-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-bottom: 12px; border-bottom: 1px solid var(--border); }
.bell-tabs button { display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--muted); border-bottom: 2px solid transparent; }
.bell-tabs [aria-selected=true] { color: var(--text); font-weight: 600; border-bottom-color: var(--accent); }
.bell-count { background: var(--accent); color: var(--surface); border-radius: 12px; font: bold 12px/19px sans-serif; min-width: 19px; padding-inline: 5px; }
.news-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.news-entry { display: grid; width: 100%; text-align: left; gap: 6px; padding-block: 16px; border-top: 1px solid var(--border); overflow-wrap: anywhere; }
.news-entry small, .news-entry span { color: var(--muted); }
.news-entry b, .news-entry:hover { color: var(--accent); }
.news-panel :deep(.wide) { margin-top: 14px; }
</style>
