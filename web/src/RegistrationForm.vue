<script setup lang="ts">
import { computed, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import ExternalProviders from './ExternalProviders.vue'
import NewsPreferences from './NewsPreferences.vue'
import TextField from './TextField.vue'
import type { ExternalProvider, ReturnTarget } from './externalAccess'
import { choices } from './news'
import { messages } from './i18n'
const props = defineProps<{ language: 'es' | 'en'; token: string; enabled: boolean; providers?: ExternalProvider[]; target?: ReturnTarget | null }>()
const emit = defineEmits<{ cancel: []; complete: [] }>()
const news = ref(choices(true))
const email = ref(''), password = ref(''), confirm = ref(''), busy = ref(false), sent = ref(false), failure = ref('')
const t = (key: string) => (messages[props.language] as Record<string, string>)[key] || key
const verifying = computed(() => !!props.token)
async function submit() {
  if (busy.value) return
  failure.value = ''
  if (verifying.value && password.value !== confirm.value) { failure.value = t('passwordMismatch'); return }
  busy.value = true
  try {
    const response = await fetch('/api/registration/' + (verifying.value ? 'verify' : 'request'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(verifying.value ? { token: props.token, password: password.value, news: news.value } : { email: email.value, language: props.language }),
    })
    if (!response.ok) {
      if (response.status === 429) throw Error(t('rateLimitWait').replace('{seconds}', response.headers.get('Retry-After') || '60'))
      throw Error((await response.json()).error || t('registrationFailed'))
    }
    password.value = ''; confirm.value = ''
    if (verifying.value) emit('complete')
    else sent.value = true
  } catch (e) { failure.value = e instanceof Error ? e.message : t('registrationFailed') }
  finally { busy.value = false }
}
</script>

<template>
  <section>
    <h1 tabindex="-1">{{ verifying ? t('verifyEmail') : t('createAccount') }}</h1>
    <p>{{ t('registrationHint') }}</p>
    <p v-if="!enabled" role="status">{{ t('registrationDisabled') }}</p>
    <form v-else class="form-stack" @submit.prevent="submit">
      <template v-if="verifying">
        <TextField v-model="password" :label="t('newPassword')" :help="t('registrationPasswordHint')" type="password" autocomplete="new-password" minlength="12" maxlength="72" required />
        <TextField v-model="confirm" :label="t('confirmPassword')" type="password" autocomplete="new-password" minlength="12" maxlength="72" required />
        <NewsPreferences registration :language="language" v-model="news" />
      </template>
      <TextField v-else v-model="email" :label="t('email')" type="email" autocomplete="email" maxlength="254" required />
      <UButton type="submit" block class="min-h-11" :disabled="busy">{{ verifying ? t('verifyAndCreate') : t('sendVerification') }}</UButton>
    </form>
    <p v-if="sent" role="status">{{ t('verificationSent') }}</p>
    <p v-if="failure" class="message error" role="alert">{{ failure }}</p>
    <ExternalProviders v-if="enabled && !verifying && providers?.length" divider :language="language" :providers="providers" :target="target || null" />
    <UButton variant="link" class="mt-2 min-h-11" :disabled="busy" @click="emit('cancel')">{{ t('backToSignIn') }}</UButton>
  </section>
</template>
