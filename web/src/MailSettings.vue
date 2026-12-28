<script setup lang="ts">
import NewsChannel from './NewsChannel.vue'
import { onMounted, ref, watch } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import CheckField from './CheckField.vue'
import SelectField from './SelectField.vue'
import TextField from './TextField.vue'
import { messages } from './i18n'
import { sessionRequest } from './sessionRequest'
const props = defineProps<{ language: 'es' | 'en' }>()
const t = (key: string) => (messages[props.language] as Record<string, string>)[key] || key
const form = ref({ host: '', port: 587, username: '', from: '', password: '', clearPassword: false })
const ports = [{ value: 587, label: '587 · STARTTLS' }, { value: 465, label: '465 · TLS' }]
const configured = ref(false), encryptionReady = ref(false), loaded = ref(false), busy = ref(false), failure = ref(''), notice = ref('')
async function request(path: string, method = 'GET', body?: unknown) {
  const response = await sessionRequest('/api/mail' + path, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  const value = await response.json()
  if (!response.ok) throw Error(value.error || t('mailFailed'))
  return value
}
function apply(value: any) {
  form.value = { host: value.host, port: value.port, username: value.username, from: value.from, password: '', clearPassword: false }
  configured.value = value.password_configured
  encryptionReady.value = value.encryption_ready; loaded.value = true
}
async function run(action: () => Promise<void>) {
  busy.value = true; failure.value = ''; notice.value = ''
  try { await action() } catch (e) { failure.value = e instanceof Error ? e.message : t('mailFailed') }
  finally { busy.value = false }
}
async function save() { await run(async () => { apply(await request('', 'PUT', form.value)); notice.value = t('mailSaved') }) }
async function test() { await run(async () => { await request('/test', 'POST'); notice.value = t('mailConnected') }) }
watch(() => form.value.clearPassword, clear => { if (clear) form.value.password = '' })
onMounted(() => run(async () => { apply(await request('')) }))
</script>

<template>
  <NewsChannel :language="language" />
  <section class="content-card sugar-ui">
    <h2>{{ t('mailSettings') }}</h2><p class="hint">{{ t('mailPurpose') }}</p>
    <p v-if="loaded && !encryptionReady" class="message error">{{ t('mailEncryptionMissing') }}</p>
    <form class="form-stack" @submit.prevent="save">
      <TextField v-model="form.host" :label="t('mailHost')" autocomplete="off" maxlength="254" required />
      <SelectField v-model="form.port" :label="t('mailPort')" :items="ports" />
      <TextField v-model="form.username" :label="t('mailUsername')" autocomplete="off" maxlength="254" required />
      <TextField v-model="form.from" :label="t('mailFrom')" type="email" autocomplete="off" maxlength="254" required />
      <p class="hint">{{ configured ? t('mailPasswordConfigured') : t('mailPasswordMissing') }}</p>
      <TextField v-model="form.password" :label="t('password')" :help="t('mailKeepPassword')" type="password" autocomplete="new-password" maxlength="4096" :disabled="form.clearPassword" />
      <CheckField v-if="configured" v-model="form.clearPassword" :label="t('mailRemovePassword')" />
      <div class="header-actions"><UButton type="submit" :disabled="busy || !loaded || (!!form.password && !encryptionReady)">{{ t('saveSettings') }}</UButton><UButton color="neutral" variant="outline" :disabled="busy || !configured" @click="test">{{ t('mailTest') }}</UButton></div>
    </form>
    <p v-if="notice" role="status">{{ notice }}</p><p v-if="failure" class="message error" role="alert">{{ failure }}</p>
  </section>
</template>
