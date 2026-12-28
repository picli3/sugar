<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import TextField from './TextField.vue'
import { labels, newsApi, type NewsPost } from './news'
const props = defineProps<{ post: NewsPost; language: 'es' | 'en' }>()
const messages = {
  es: {
    title: 'Envíos por correo', count: 'Destinatarios', review: 'Revisar envío', disabled: 'Envío desactivado. Revisa Configuración → Correo → Novedades por correo.',
    test: 'Enviarme una prueba', sent: 'Prueba aceptada por SMTP', now: 'Enviar ahora', schedule: 'Programar envío',
    when: 'Fecha y hora local opcional', stop: 'Cancelar pendientes', cancelled: 'Cancelado', history: 'Historial', text: 'Texto plano',
    pending: 'Pendientes', sending: 'En curso', accepted: 'Aceptados por SMTP', skipped: 'Omitidos', failed: 'Fallidos', uncertain: 'Inciertos',
    stale: 'La publicación cambió. Vuelve a abrirla.', confirm: '¿Confirmas el envío?', original: 'Idioma del mensaje', date: 'Revisa la fecha y hora.',
  },
  en: {
    title: 'Email campaigns', count: 'Recipients', review: 'Review email', disabled: 'Delivery disabled. Check Settings → Email → News by email.',
    test: 'Send a test to myself', sent: 'Test accepted by SMTP', now: 'Send now', schedule: 'Schedule',
    when: 'Optional local date and time', stop: 'Cancel pending', cancelled: 'Cancelled', history: 'History', text: 'Plain text',
    pending: 'Pending', sending: 'Sending', accepted: 'Accepted by SMTP', skipped: 'Skipped', failed: 'Failed', uncertain: 'Uncertain',
    stale: 'This post changed. Reopen it.', confirm: 'Confirm this mailing?', original: 'Message language', date: 'Check the date and time.',
  },
}
const t = computed(() => messages[props.language])
type State = 'pending' | 'sending' | 'accepted' | 'skipped' | 'failed' | 'uncertain'
type Campaign = { id: string; scheduled_at: string; version: number; cancelled_at: string | null; counts: Partial<Record<State, number>> }
type Review = { version: number; enabled: boolean; subject: string; text: string; count: number; stamp: string }
const history = ref<Campaign[]>([]), review = ref<Review>()
function resetReview() { review.value = undefined }
onMounted(() => window.addEventListener('sugar:news-channel', resetReview))
onUnmounted(() => window.removeEventListener('sugar:news-channel', resetReview))
const path = 'admin/news/' + props.post.id
const busy = ref(false), error = ref(''), notice = ref(''), at = ref('')
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
async function run(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = notice.value = ''
  try { await fn() }
  catch (e) { error.value = e instanceof Error ? e.message : labels[props.language].failed }
  finally { busy.value = false }
}
async function refresh() { history.value = await newsApi(path + '/mail') }
function prepare() {
  void run(async () => {
    review.value = undefined
    const data = await newsApi(path + '/preview')
    if (data.version !== props.post.version) throw Error(t.value.stale)
    review.value = data
  })
}
function send(test: boolean) {
  const data = review.value
  if (!data?.enabled) return
  const date = at.value ? new Date(at.value) : null
  if (!test && date && !(date.getTime() > Date.now())) { error.value = t.value.date; return }
  const when = date ? date.toLocaleString(props.language) + ' ' + zone : t.value.now
  if (!confirm(test ? t.value.test + '?' : [t.value.confirm, data.subject, t.value.count + ' · ' + data.count, when].join('\n'))) return
  void run(async () => {
    if (test) {
      await newsApi(path + '/test', 'POST', { stamp: data.stamp })
      notice.value = t.value.sent
    } else {
      review.value = undefined
      await newsApi(path + '/mail', 'POST', { stamp: data.stamp, confirm: true, at: date?.toISOString() })
      await refresh()
    }
  })
}
function cancel(id: string) {
  if (!confirm(t.value.stop + '?')) return
  void run(async () => { await newsApi(path + '/mail/' + id + '/cancel', 'POST', {}); await refresh() })
}
onMounted(() => run(refresh))
</script>
<template>
  <section class="news-mail">
    <h2>{{ t.title }}</h2>
    <div class="header-actions">
      <UButton v-if="post.state === 'published' && !history.some(c => c.version === post.version)"
        color="neutral" variant="outline" :disabled="busy" @click="prepare">{{ t.review }}</UButton>
      <UButton color="neutral" variant="outline" :disabled="busy" @click="run(refresh)">{{ labels[language].retry }}</UButton>
    </div>
    <div v-if="review" class="mail-review">
      <strong>{{ review.subject }}</strong>
      <p>{{ labels[language][post.content.topic] }} · {{ t.count }} {{ review.count }} · {{ t.original }} {{ post.content.language.toUpperCase() }}</p>
      <article :lang="post.content.language">
        <strong class="eyebrow">Sugar</strong>
        <h3>{{ post.content.title }}</h3>
        <img v-if="post.content.image" :src="post.content.image" :alt="post.content.alt" />
        <p>{{ post.content.summary }}</p>
        <span>{{ post.content.language === 'es' ? 'Leer en Sugar' : 'Read in Sugar' }}</span>
        <p v-if="post.content.link">{{ post.content.link }}</p>
        <small>{{ post.content.language === 'es' ? 'Gestionar o cancelar suscripción' : 'Manage or unsubscribe' }}</small>
      </article>
      <details><summary>{{ t.text }}</summary><pre>{{ review.text }}</pre></details>
      <p v-if="!review.enabled" class="hint">{{ t.disabled }}</p>
      <template v-else>
        <TextField v-model="at" :label="t.when + ' · ' + zone" type="datetime-local" />
        <div class="header-actions">
          <UButton color="neutral" variant="outline" :disabled="busy" @click="send(true)">{{ t.test }}</UButton>
          <UButton :disabled="busy || !review.count" @click="send(false)">{{ at ? t.schedule : t.now }}</UButton>
        </div>
      </template>
    </div>
    <p v-if="error" class="message error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <h3 v-if="history.length">{{ t.history }}</h3>
    <section v-for="item in history" :key="item.id" class="history-item">
      <strong>v{{ item.version }} · {{ new Date(item.scheduled_at).toLocaleString(language) }}</strong>
      <p v-for="(count, key) in item.counts" :key="key">{{ t[key] }} · {{ count }}</p>
      <span v-if="item.cancelled_at">{{ t.cancelled }}</span>
      <UButton v-else-if="item.counts.pending" color="error" variant="outline" :disabled="busy" @click="cancel(item.id)">{{ t.stop }}</UButton>
    </section>
  </section>
</template>
<style scoped>
.news-mail { border-top: 1px solid var(--border); padding-top: 20px; margin-top: 20px; }
.mail-review, .news-mail h3 { margin-top: 18px; }
.mail-review article { margin: 14px auto; max-width: 600px; border: 1px solid var(--border); border-radius: 12px; padding: 16px; }
.mail-review article span { color: var(--accent); }
.mail-review summary { cursor: pointer; padding-block: 12px; }
.mail-review pre { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
