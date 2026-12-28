<script setup lang="ts">
import NewsMail from './NewsMail.vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { labels, newsApi, newsLabels, topics, type NewsPost } from './news'
import UButton from '@nuxt/ui/components/Button.vue'
import UFormField from '@nuxt/ui/components/FormField.vue'
import UTextarea from '@nuxt/ui/components/Textarea.vue'
import NewsArticle from './NewsArticle.vue'
import SelectField from './SelectField.vue'
import TextField from './TextField.vue'

const props = defineProps<{ language: 'es' | 'en' }>()
const t = computed(() => newsLabels[props.language])
const languages = [{ value: 'es' as const, label: 'Español' }, { value: 'en' as const, label: 'English' }]
const topicItems = computed(() => topics.map(value => ({ value, label: labels[props.language][value] })))
const posts = ref<NewsPost[]>([]), post = ref<NewsPost>()
const busy = ref(false), error = ref(''), more = ref(false), preview = ref(false), compact = ref(false)
let page = 0
const original = ref('')
const dirty = computed(() => !!post.value && JSON.stringify(post.value.content) !== original.value)
function guard(e: BeforeUnloadEvent) {
  if (dirty.value) { e.preventDefault(); e.returnValue = true }
}
function guardNavigation(event: MouseEvent) {
  if (!dirty.value || !(event.target instanceof Element)) return
  if (!event.target.closest('.sidebar nav button:not(.active), .sidebar-foot button, .sugar-topbar .brand-lockup')) return
  if (confirm(t.value.discard)) return
  event.preventDefault()
  event.stopPropagation()
}
async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await task() }
  catch (e) { error.value = e instanceof Error ? e.message : labels[props.language].failed }
  finally { busy.value = false }
}
function list(next = false) {
  return run(async () => {
    const index = next ? page + 1 : 0
    const result = await newsApi('admin/news?page=' + index)
    posts.value = next ? [...posts.value, ...result.items] : result.items
    more.value = result.more
    page = index
  })
}
function accept(value: NewsPost) {
  post.value = value
  original.value = JSON.stringify(value.content)
  preview.value = false
}
function open(id?: string) {
  return run(async () => accept(id ? await newsApi('admin/news/' + id) : {
    id: '', version: 0, state: 'draft',
    content: { topic: 'features', language: props.language, title: '', summary: '', body: '', link: '', alt: '' },
  }))
}
function back() {
  if (dirty.value && !confirm(t.value.discard)) return
  post.value = undefined
  void list()
}
async function save(state: NewsPost['state']) {
  const item = post.value
  if (!item || (state !== 'draft' && !confirm(t.value.confirm))) return
  await run(async () => {
    const result = await newsApi('admin/news' + (item.id ? '/' + item.id : ''), item.id ? 'PUT' : 'POST',
      { version: item.version, state, content: item.content })
    accept(result)
    if (state !== 'draft') window.dispatchEvent(new Event('sugar:news'))
  })
}
function cover(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  void run(async () => {
    if (file.size > 1_000_000 || !['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error(t.value.image)
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(Error(t.value.image))
      reader.readAsDataURL(file)
    })
    if (post.value) post.value.content.image = data
  })
}
onMounted(() => {
  window.addEventListener('beforeunload', guard)
  document.addEventListener('click', guardNavigation, true)
  void list()
})
onUnmounted(() => {
  window.removeEventListener('beforeunload', guard)
  document.removeEventListener('click', guardNavigation, true)
})
</script>
<template>
  <section class="content-card sugar-ui news-editor">
    <div class="section-heading">
      <h2>{{ t.title }}</h2>
      <UButton v-if="!post" :disabled="busy" @click="open()">+ {{ t.new }}</UButton>
      <UButton v-else color="neutral" variant="outline" :disabled="busy" @click="back">{{ t.back }}</UButton>
    </div>
    <template v-if="!post">
      <p v-if="!busy && !posts.length">{{ t.empty }}</p>
      <button v-for="item in posts" :key="item.id" class="news-row secondary" :disabled="busy" @click="open(item.id)">
        <strong>{{ item.content.title }}</strong>
        <small>{{ t[item.state] }} · {{ labels[language][item.content.topic] }}</small>
      </button>
      <UButton v-if="more" color="neutral" variant="outline" class="mt-3" :disabled="busy" @click="list(true)">{{ t.more }}</UButton>
      <UButton v-if="error" color="neutral" variant="outline" class="mt-3" @click="list()">{{ t.retry }}</UButton>
    </template>
    <template v-else>
      <strong>{{ t[post.state] }} {{ dirty ? '•' : '' }}</strong>
      <p class="hint">{{ t.notice }}</p>
      <div class="header-actions">
        <UButton color="neutral" variant="outline" @click="preview = !preview">{{ preview ? t.edit : t.preview }}</UButton>
        <UButton v-if="preview" color="neutral" variant="outline" @click="compact = !compact">{{ compact ? t.desktop : t.compact }}</UButton>
      </div>
      <NewsArticle v-if="preview" :class="{ compact }" :language="language" :content="post.content" />
      <fieldset v-else :disabled="busy" class="form-stack mt-4">
        <div class="settings-pairs">
          <SelectField v-model="post.content.topic" :label="t.topic" :items="topicItems" />
          <SelectField v-model="post.content.language" :label="t.language" :items="languages" />
        </div>
        <TextField v-model="post.content.title" :label="t.name" maxlength="140" />
        <TextField v-model="post.content.summary" :label="t.summary" maxlength="400" />
        <UFormField :label="t.body"><UTextarea v-model="post.content.body" maxlength="20000" :rows="9" class="w-full" :ui="{ base: 'text-base' }" /></UFormField>
        <TextField v-model="post.content.link" :label="t.link" type="url" maxlength="1500" />
        <label>{{ t.image }}<input type="file" class="mt-1.5 block min-h-11 w-full text-base font-normal" accept="image/png,image/jpeg,image/webp" @change="cover" /></label>
        <template v-if="post.content.image">
          <img class="max-h-36" :src="post.content.image" :alt="post.content.alt" />
          <TextField v-model="post.content.alt" :label="t.alt" maxlength="200" />
          <UButton color="neutral" variant="outline" @click="post.content.image = undefined">{{ t.remove }}</UButton>
        </template>
      </fieldset>
      <div class="header-actions">
        <UButton v-if="post.state !== 'published'" :disabled="busy || !post.content.title.trim()" @click="save('draft')">{{ t.save }}</UButton>
        <UButton v-if="post.id" color="neutral" variant="outline" :disabled="busy || !post.content.body.trim() || !post.content.summary.trim()" @click="save('published')">
          {{ post.state === 'published' ? t.update : t.publish }}
        </UButton>
        <UButton v-if="post.state === 'published'" color="error" variant="outline" :disabled="busy || dirty" @click="save('withdrawn')">{{ t.withdraw }}</UButton>
      </div>
    </template>
    <NewsMail v-if="post?.id && !dirty" :key="post.id + post.version" :post="post" :language="language" />
    <p v-if="error" role="alert" class="message error">{{ error }}</p>
  </section>
</template>
<style scoped>
.news-editor .section-heading { flex-wrap: wrap; }
.news-row { width: 100%; display: grid; text-align: left; gap: 6px; margin-top: 10px; overflow-wrap: anywhere; }
.news-row small { color: var(--muted); }
.news-editor .news-article { margin: 16px auto; padding: 16px; border: 1px solid var(--border); border-radius: 12px; }
.compact { max-width: 360px; }
</style>
