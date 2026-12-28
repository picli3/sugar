<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import CheckField from './CheckField.vue'
import TextField from './TextField.vue'
import { messages } from './i18n'
import { mfaRequest, type MfaSetup, type MfaStatus } from './mfa'
const props = defineProps<{ language: 'es' | 'en'; admin: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const t = (key: string) => (messages[props.language] as Record<string, string>)[key] || messages[props.language].mfaFailed
const status = ref<MfaStatus>(), setup = ref<MfaSetup>(), codes = ref<string[]>([]), password = ref(''), code = ref(''), recovery = ref(false), confirmed = ref(false)
const action = ref<'regenerate' | 'disable' | ''>(''), busy = ref(false), failure = ref(''), notice = ref(''), confirmInput = ref<{ focus: () => void }>(), passwordInput = ref<{ focus: () => void }>(), heading = ref<HTMLElement>()
let active = true
const request = (path = '', body?: unknown) => mfaRequest('/me/mfa' + path, body, t)
async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; failure.value = ''; notice.value = ''
  try { await task() } catch (e) { if (active) failure.value = e instanceof Error ? e.message : t('mfaFailed') }
  finally { password.value = ''; code.value = ''; busy.value = false }
}
async function refresh() { const value = await request(); if (active) status.value = value }
async function begin() {
  await run(async () => { const value = await request('/enroll', { currentPassword: password.value }); if (active) setup.value = value })
  // The field stays disabled, and can't take the focus, until the request ends.
  if (setup.value) { await nextTick(); confirmInput.value?.focus() }
}
async function confirm() {
  await run(async () => {
    const result = await request('/confirm', { enrollmentId: setup.value!.enrollmentId, code: code.value })
    if (!active) return
    codes.value = result.recoveryCodes; setup.value = undefined; emit('changed'); notice.value = t('mfaSessionsChanged'); await refresh()
  })
}
async function manage() {
  await run(async () => {
    const result = await request(action.value === 'disable' ? '/disable' : '/recovery-codes', { currentPassword: password.value, code: code.value, recovery: recovery.value })
    if (!active) return
    codes.value = result.recoveryCodes || []; action.value = ''; confirmed.value = false; recovery.value = false; emit('changed'); notice.value = t('mfaSessionsChanged'); await refresh()
  })
}
function download() {
  const url = URL.createObjectURL(new Blob(['Sugar — ' + t('mfaRecoveryCode') + '\n\n' + codes.value.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }))
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'sugar-recovery-codes.txt'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function cancel() { setup.value = undefined; action.value = ''; password.value = ''; code.value = ''; recovery.value = false; confirmed.value = false }
// The form replaces the button that opened it and vice versa, so keep the focus inside the card.
async function open(next: 'regenerate' | 'disable') { action.value = next; await nextTick(); passwordInput.value?.focus() }
async function dismiss() { cancel(); await nextTick(); heading.value?.focus() }
watch(recovery, () => { code.value = '' })
onMounted(() => run(refresh))
onUnmounted(() => { active = false; cancel(); codes.value = [] })
</script>
<template>
  <section v-if="admin || status?.enabled || failure" class="content-card sugar-ui">
    <h2 ref="heading" tabindex="-1">{{ t('mfaTitle') }}</h2><p class="hint">{{ t('mfaHint') }}</p>
    <p v-if="failure" class="message error" role="alert">{{ failure }}</p><p v-if="notice" role="status">{{ notice }}</p>
    <template v-if="codes.length">
      <p role="status">{{ t('mfaCodesHint') }}</p><div class="mfa-codes"><code v-for="value in codes" :key="value">{{ value }}</code></div>
      <div class="header-actions"><UButton color="neutral" variant="outline" @click="download">{{ t('mfaDownloadCodes') }}</UButton><UButton @click="codes=[]">{{ t('mfaCodesSaved') }}</UButton></div>
    </template>
    <form v-else-if="setup" class="form-stack" @submit.prevent="confirm">
      <p class="hint">{{ t('mfaSetupHint') }}</p><TextField :model-value="setup.secret" :label="t('mfaSecret')" readonly autocomplete="off" spellcheck="false" @focus="($event.target as HTMLInputElement).select()" />
      <p><a :href="setup.uri" rel="noreferrer">{{ t('mfaOpenApp') }}</a></p>
      <TextField ref="confirmInput" v-model="code" :label="t('mfaCode')" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required :disabled="busy" />
      <div class="header-actions"><UButton type="submit" :disabled="busy">{{ t('mfaConfirm') }}</UButton><UButton color="neutral" variant="outline" :disabled="busy" @click="dismiss">{{ t('cancel') }}</UButton></div>
    </form>
    <form v-else-if="action" @submit.prevent="manage">
      <fieldset :disabled="busy" class="form-stack">
        <TextField ref="passwordInput" v-model="password" :label="t('currentPassword')" type="password" autocomplete="current-password" maxlength="1024" required />
        <CheckField v-model="recovery" :label="t('mfaUseRecovery')" />
        <TextField v-model="code" :label="t(recovery ? 'mfaRecoveryCode' : 'mfaCode')" :inputmode="recovery ? 'text' : 'numeric'" autocomplete="one-time-code" :maxlength="recovery ? 64 : 6" :pattern="recovery ? undefined : '[0-9]{6}'" autocapitalize="characters" spellcheck="false" required />
        <CheckField v-if="action==='disable'" v-model="confirmed" :label="t('mfaDisableWarning')" />
        <div class="header-actions"><UButton type="submit" :color="action==='disable' ? 'error' : 'primary'" :disabled="action==='disable' && !confirmed">{{ t(action==='disable' ? 'mfaDisable' : 'mfaRegenerate') }}</UButton><UButton color="neutral" variant="outline" @click="dismiss">{{ t('cancel') }}</UButton></div>
      </fieldset>
    </form>
    <template v-else-if="status">
      <p>{{ t(status.enabled ? 'mfaEnabled' : 'mfaOff') }}</p>
      <template v-if="status.enabled"><p>{{ t('mfaRemaining').replace('{count}', String(status.recoveryCodesRemaining)) }}</p><p class="hint">{{ t('mfaRecoveryHint') }}</p>
        <div class="header-actions"><UButton color="neutral" variant="outline" :disabled="busy" @click="open('regenerate')">{{ t('mfaRegenerate') }}</UButton><UButton color="error" variant="outline" :disabled="busy" @click="open('disable')">{{ t('mfaDisable') }}</UButton></div>
      </template>
      <form v-else-if="status.canEnroll" class="form-stack" @submit.prevent="begin"><TextField v-model="password" :label="t('currentPassword')" type="password" autocomplete="current-password" maxlength="1024" required :disabled="busy" /><UButton type="submit" :disabled="busy">{{ t('mfaBegin') }}</UButton></form>
      <p v-else class="hint">{{ t('mfaUnavailable') }}</p>
    </template>
    <UButton variant="link" class="mt-2" :disabled="busy" @click="run(refresh)">{{ t('retry') }}</UButton>
  </section>
</template>
