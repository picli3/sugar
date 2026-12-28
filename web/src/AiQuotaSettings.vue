<script setup lang="ts">
import { onMounted, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import TextField from './TextField.vue'
import AiUsagePanel from './AiUsage.vue'
import { aiApi, type AiUsage, aiMessages } from './ai'
const props = defineProps<{ language: 'es' | 'en' }>()
const config = ref<Record<string, number> | null>(null), busy = ref(false), error = ref(''), saved = ref(false)
const fields = [
  ['periodHours','Periodo (horas)','Period (hours)',1,744],
  ['userRequests','Solicitudes por cuenta','Requests per account',0,1000000000],
  ['globalRequests','Solicitudes de la plataforma','Platform requests',0,1000000000],
  ['userTokens','Presupuesto de tokens por cuenta','Token budget per account',0,1000000000],
  ['globalTokens','Presupuesto de tokens de la plataforma','Platform token budget',0,1000000000],
  ['maxConcurrent','Consultas simultáneas de la plataforma','Concurrent platform requests',1,32],
] as const
const t = (key: string) => (aiMessages[props.language] as Record<string,string>)[key] || key
async function run(task: () => Promise<void>) { busy.value = true; error.value = ''; saved.value = false; try { await task() } catch(e) { error.value = t(e instanceof Error ? e.message : 'aiNetworkError') } finally { busy.value = false } }
const budget = ref<AiUsage | null>(null)
const usageError = ref('')
let generation = 0
async function refreshUsage() {
  const current = ++generation
  usageError.value = ''
  try {
    const result = await aiApi('/ai/usage')
    if (current === generation) budget.value = result
  } catch (e) {
    if (current !== generation) return
    budget.value = null
    usageError.value = t(e instanceof Error ? e.message : 'aiNetworkError')
  }
}
defineExpose({ refreshUsage })
async function load() {
  await run(async () => {
    config.value = await aiApi('/ai/quotas')
    await refreshUsage()
  })
}
async function save() {
  await run(async () => {
    if (!config.value) return
    config.value = await aiApi('/ai/quotas', 'PUT', { ...config.value, expectedVersion: config.value.version })
    saved.value = true
    await refreshUsage()
  })
}
onMounted(load)
</script>
<template>
  <section class="content-card sugar-ui ai-settings">
    <h2>{{ t('aiQuotaTitle') }}</h2><p class="hint">{{ language === 'es' ? 'Presupuestos de solicitudes y tokens; no representan dinero ni el saldo de DeepSeek. Se reserva una estimación conservadora antes de llamar. Los fallos sin consumo confirmado conservan la reserva. Las pruebas de conexión también cuentan.' : 'Request and token budgets, not money or DeepSeek account balance. A conservative allowance is reserved before calling. Failures without confirmed usage retain the reservation. Connection tests also count.' }}</p>
    <p v-if="error" class="message error" role="alert">{{ error }}</p><p v-if="saved" role="status">{{ t('aiSave') }} ✓</p>
    <p v-if="usageError" class="message error" role="alert">{{ usageError }}</p>
    <AiUsagePanel v-if="budget" :budget="budget" :language="language" />
    <form v-if="config" @submit.prevent="save"><fieldset :disabled="busy" class="form-stack"><TextField v-for="[key,es,en,min,max] in fields" :key="key" v-model="config[key]" :label="language === 'es' ? es : en" type="number" :min="min" :max="max" step="1" required /><div class="ai-actions"><UButton type="submit">{{ t('aiSave') }}</UButton><UButton color="neutral" variant="outline" @click="load">{{ t('aiReload') }}</UButton></div></fieldset></form>
  </section>
</template>
