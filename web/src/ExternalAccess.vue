<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import ExternalProviders from './ExternalProviders.vue'
import NewsPreferences from './NewsPreferences.vue'
import SelectField from './SelectField.vue'
import TextField from './TextField.vue'
import { externalNames, type ExternalFlow, type ExternalProvider, type ReturnTarget } from './externalAccess'
import { messages } from './i18n'

const props = defineProps<{ flow: ExternalFlow; providers: ExternalProvider[]; target: ReturnTarget | null }>()
const emit = defineEmits<{ cancel: [] }>()
const language = defineModel<'es' | 'en'>('language', { required: true })
const t = (key: string) => (messages[language.value] as Record<string, string>)[key] || key
const state = props.flow.state
const cancelled = computed(() => state.failure?.key === 'externalCancelled')
const title = computed(() => t(({
  callback: 'externalCheckingTitle', email: 'externalEmailTitle', sent: 'verifyEmail', confirm: 'externalConfirmTitle',
  failed: cancelled.value ? 'externalCancelledTitle' : 'externalFailedTitle',
})[state.step]))
// Starting again can't help when Sugar rejected the account itself.
const retry = computed(() => {
  const useful = state.step === 'sent' || (state.step === 'failed' &&
    !['externalRegistrationClosed', 'externalDenied', 'externalSignInToLink', 'mfaRateLimited'].includes(state.failure?.key || ''))
  return useful ? props.providers.filter(name => name === state.provider) : []
})
const languages = [{ value: 'es' as const, label: 'Español' }, { value: 'en' as const, label: 'English' }]

// Each step replaces the focused control, so move the focus to the heading and let it be announced.
const heading = ref<HTMLElement>()
onMounted(() => heading.value?.focus())
watch(() => state.step, () => heading.value?.focus(), { flush: 'post' })
watch(() => state.busy, async busy => {
  await nextTick()
  if (!busy && document.activeElement === document.body) heading.value?.focus()
})
</script>

<template>
  <section>
    <h1 ref="heading" tabindex="-1">{{ title }}</h1>
    <p v-if="state.step === 'callback'" role="status">{{ t('externalChecking').replace('{provider}', state.provider ? externalNames[state.provider] : '') }}</p>
    <form v-else-if="state.step === 'email'" class="form-stack" @submit.prevent="flow.email(language)">
      <p>{{ t('externalEmailHint') }}</p>
      <TextField v-model="state.email" :label="t('email')" type="email" autocomplete="email" maxlength="254" required />
      <UButton type="submit" block class="min-h-11" :disabled="state.busy">{{ t('sendVerification') }}</UButton>
    </form>
    <p v-else-if="state.step === 'sent'" role="status">{{ t('externalSent') }}</p>
    <form v-else-if="state.step === 'confirm'" class="form-stack" @submit.prevent="flow.confirm(language)">
      <p>{{ t('externalConfirmHint') }}</p>
      <SelectField v-model="language" :label="t('externalLanguage')" :items="languages" />
      <NewsPreferences registration :language="language" v-model="state.news" />
      <UButton type="submit" block class="min-h-11" :disabled="state.busy">{{ t('createAccount') }}</UButton>
    </form>
    <p v-if="state.failure" :class="{ 'message error': !cancelled }" :role="cancelled ? 'status' : 'alert'">{{ t(state.failure.key).replace('{seconds}', state.failure.wait) }}</p>
    <ExternalProviders v-if="retry.length" :language="language" :providers="retry" :target="target" />
    <UButton v-if="state.step !== 'callback'" variant="link" class="mt-2 min-h-11" :disabled="state.busy" @click="emit('cancel')">{{ t('backToSignIn') }}</UButton>
  </section>
</template>
