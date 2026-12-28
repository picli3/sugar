<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import USwitch from '@nuxt/ui/components/Switch.vue'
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
  <section class="content-card sugar-ui" :aria-busy="busy">
    <h2>{{ t.title }}</h2>
    <template v-if="state">
      <!-- Controlled: the switch only moves after the confirmation and the server reply. -->
      <USwitch :model-value="state.enabled" :aria-label="t.title" :disabled="busy || !state.available" size="xl"
        :label="!state.available ? t.locked : state.enabled ? t.on : t.off"
        :ui="{ base: 'data-[state=unchecked]:bg-[var(--text-muted)]', container: 'mt-2.5', wrapper: 'ms-0', label: 'check-label cursor-pointer py-3 ps-2.5 text-sm' }"
        @update:model-value="update(true)" />
      <p role="status">{{ t.pending }} · {{ state.pending }}</p>
      <p class="hint">{{ t.hint }}</p>
    </template>
    <template v-if="failure">
      <p class="message error" role="alert">{{ failure }}</p>
      <UButton color="neutral" variant="outline" :disabled="busy" @click="update()">{{ t.retry }}</UButton>
    </template>
  </section>
</template>
