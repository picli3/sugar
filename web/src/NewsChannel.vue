<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { newsApi } from './news'

const props = defineProps<{ language: 'es' | 'en' }>()
const t = computed(() => props.language === 'es' ? {
  title: 'Novedades por correo', on: 'Activo', off: 'En pausa', locked: 'Desactivado en el servidor',
  hint: 'La pausa conserva los envíos programados. Los correos en curso pueden terminar. La verificación y la recuperación de cuenta siguen funcionando.',
  pending: 'Envíos pendientes', confirm: 'Los envíos vencidos se procesarán de inmediato. ¿Reanudar?',
  retry: 'Actualizar', failed: 'No se pudo consultar el estado del envío.',
} : {
  title: 'News by email', on: 'Active', off: 'Paused', locked: 'Disabled on the server',
  hint: 'Pausing keeps scheduled emails in the queue. Emails in progress may finish. Verification and account recovery are unaffected.',
  pending: 'Pending emails', confirm: 'Overdue emails will be processed immediately. Resume?',
  retry: 'Refresh', failed: 'Could not load delivery status.',
})
type Channel = { available: boolean; enabled: boolean; pending: number; version: number }
const state = ref<Channel>()
const busy = ref(false)
const failure = ref('')
const path = 'admin/news/channel'

async function update(change = false) {
  const current = state.value
  if (busy.value || (change && !current?.available)) return
  if (change && current && !current.enabled && current.pending &&
      !window.confirm(`${t.value.pending}: ${current.pending}. ${t.value.confirm}`)) return
  busy.value = true
  failure.value = ''
  try {
    if (change && current) {
      state.value = await newsApi(path, 'PUT', {
        enabled: !current.enabled, pending: current.pending, version: current.version,
      })
      window.dispatchEvent(new Event('sugar:news-channel'))
    } else state.value = await newsApi(path)
  } catch (e) {
    state.value = undefined
    failure.value = e instanceof Error && e.message ? e.message : t.value.failed
  } finally { busy.value = false }
}
onMounted(() => update())
</script>

<template>
  <section class="content-card news-channel" :aria-busy="busy">
    <h2>{{ t.title }}</h2>
    <template v-if="state">
      <button type="button" role="switch" class="secondary" :aria-label="t.title"
        :aria-checked="state.enabled" :disabled="busy || !state.available" @click="update(true)">
        <span aria-hidden="true"></span>
        {{ !state.available ? t.locked : state.enabled ? t.on : t.off }}
      </button>
      <p role="status">{{ t.pending }} · {{ state.pending }}</p>
      <p class="hint">{{ t.hint }}</p>
    </template>
    <template v-if="failure">
      <p class="message error" role="alert">{{ failure }}</p>
      <button class="secondary" type="button" :disabled="busy" @click="update()">{{ t.retry }}</button>
    </template>
  </section>
</template>

<style scoped>
.news-channel button { display: inline-flex; align-items: center; gap: 10px; justify-self: start; }
.news-channel button span { flex: none; background: #64748b; border-radius: 14px; padding: 3px; width: 40px; box-sizing: border-box; }
.news-channel button span::before { content: ''; display: block; width: 16px; height: 16px; border-radius: 50%; background: white; }
.news-channel [aria-checked=true] span { background: #08795d; }
.news-channel [aria-checked=true] span::before { transform: translateX(18px); }
</style>
