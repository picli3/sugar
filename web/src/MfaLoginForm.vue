<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import CheckField from './CheckField.vue'
import TextField from './TextField.vue'
import { messages } from './i18n'
import { mfaRequest, type MfaChallenge } from './mfa'
import type { User } from './types'
const props = defineProps<{ language: 'es' | 'en'; challenge: MfaChallenge }>()
const emit = defineEmits<{ complete: [user: User]; cancel: [] }>()
const t = (key: string) => (messages[props.language] as Record<string, string>)[key] || messages[props.language].mfaFailed
const code = ref(''), recovery = ref(false), reset = ref(false), busy = ref(false), failure = ref(''), input = ref<{ focus: () => void }>()
let active = true
const expires = computed(() => new Date(props.challenge.expiresAt).toLocaleTimeString(props.language, { hour: '2-digit', minute: '2-digit' }))
async function submit() {
  if (busy.value) return
  busy.value = true; failure.value = ''
  try {
    const result = await mfaRequest(recovery.value && reset.value ? '/login/mfa/recover' : '/login/mfa', { challenge: props.challenge.challenge, code: code.value, ...(reset.value && recovery.value ? {} : { recovery: recovery.value }) }, t, true)
    if (active) emit('complete', result)
  } catch (e) { if (active) failure.value = e instanceof Error ? e.message : t('mfaFailed') }
  finally { code.value = ''; busy.value = false }
  // Disabling the fields while waiting drops the focus; return it to type the next code.
  if (active && failure.value) await focusCode()
}
async function focusCode() { await nextTick(); input.value?.focus() }
watch(recovery, () => { code.value = ''; reset.value = false })
onMounted(focusCode)
onUnmounted(() => { active = false; code.value = '' })
</script>
<template>
  <h1>{{ t('mfaLoginTitle') }}</h1><p>{{ t('mfaLoginHint') }}</p><p class="hint">{{ t('mfaExpires').replace('{time}', expires) }}</p>
  <form @submit.prevent="submit">
    <fieldset :disabled="busy" class="form-stack">
      <CheckField v-model="recovery" :label="t('mfaUseRecovery')" />
      <TextField ref="input" v-model="code" :label="t(recovery ? 'mfaRecoveryCode' : 'mfaCode')" :inputmode="recovery ? 'text' : 'numeric'" autocomplete="one-time-code" :maxlength="recovery ? 64 : 6" :pattern="recovery ? undefined : '[0-9]{6}'" autocapitalize="characters" spellcheck="false" required />
      <CheckField v-if="recovery" v-model="reset" :label="t('mfaLostDevice')" />
      <p v-if="recovery && reset" class="hint">{{ t('mfaLostWarning') }}</p>
      <UButton type="submit" block class="min-h-11">{{ t(recovery && reset ? 'mfaRecoverButton' : 'signIn') }}</UButton>
      <UButton variant="link" block class="min-h-11" @click="emit('cancel')">{{ t('back') }}</UButton>
    </fieldset>
  </form>
  <p v-if="failure" class="message error" role="alert">{{ failure }}</p>
</template>
