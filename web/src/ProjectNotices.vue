<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { labels, newsApi, newsLabels } from './news'
import { appendNotices, noticeLabels, noticeText, type Notice } from './notices'

const props = defineProps<{ language: 'es' | 'en' }>()
const emit = defineEmits<{ unread: [count: number]; open: [id: string] }>()
const text = computed(() => noticeLabels[props.language])
const items = ref<Notice[]>([]), next = ref<string | null>(null), busy = ref(false), failed = ref('')
let retry = () => load()

async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  failed.value = ''
  retry = () => run(task)
  try { await task() }
  catch (e) { failed.value = e instanceof Error && e.message ? e.message : labels[props.language].failed }
  finally { busy.value = false }
}
const load = (more = false) => run(async () => {
  const result = await newsApi('notices' + (more && next.value ? '?before=' + encodeURIComponent(next.value) : ''))
  items.value = more ? appendNotices(items.value, result.items) : result.items
  next.value = result.next
})
async function markRead(item: Notice) {
  const { unread } = await newsApi('notices/read', 'POST', { id: item.id })
  item.unread = false
  emit('unread', unread)
}
async function mark(item: Notice, event: MouseEvent) {
  const row = (event.currentTarget as HTMLElement).closest('li')
  await run(() => markRead(item))
  // The button disappears once read; keep the keyboard position on the same notice.
  if (!item.unread) row?.focus()
}
const open = (item: Notice) => run(async () => {
  // Failing to record the reading must not keep someone out of their project.
  if (item.unread) await markRead(item).catch(() => {})
  emit('open', item.project_id!)
})
onMounted(() => load())
</script>

<template>
  <div :aria-busy="busy">
    <p v-if="!items.length && !busy && !failed" class="hint">{{ text.empty }}</p>
    <ul>
      <li v-for="item in items" :key="item.id" tabindex="-1">
        <small>{{ new Date(item.created_at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }) }}<b v-if="item.unread"> ● {{ newsLabels[language].unread }}</b></small>
        <strong>{{ item.project_name }}</strong>
        <span>{{ noticeText(item, language) }}</span>
        <span v-if="item.kind !== 'revoked' && !item.can_open">{{ text.closed }}</span>
        <div v-if="item.can_open || item.unread">
          <button v-if="item.can_open" class="secondary" :aria-label="text.open + ': ' + item.project_name" @click="open(item)">{{ text.open }}</button>
          <button v-if="item.unread" class="link-button" :aria-label="text.mark + ': ' + item.project_name" @click="mark(item, $event)">{{ text.mark }}</button>
        </div>
      </li>
    </ul>
    <button v-if="next" class="secondary wide" @click="load(true)">{{ text.more }}</button>
    <p v-if="busy" role="status">…</p>
    <div v-if="failed" role="alert" class="message error">{{ failed }} <button @click="retry()">{{ newsLabels[language].retry }}</button></div>
  </div>
</template>

<style scoped>
ul { list-style: none; margin: 0; padding: 0; }
li { display: grid; gap: 6px; padding-block: 16px; border-top: 1px solid var(--border); overflow-wrap: anywhere; }
li small, li span { color: var(--muted); }
li b { color: var(--accent); }
li div { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
