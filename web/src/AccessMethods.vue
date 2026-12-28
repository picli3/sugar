<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import CheckField from './CheckField.vue'
import TextField from './TextField.vue'
import { accessFailure, accessStatus, addPassword, finishLink, markLink, startLink, unlinkMethod, type AccessProof, type AccessStatus, type LinkReturn } from './accessMethods'
import { externalNames, type ExternalProvider } from './externalAccess'
import { messages } from './i18n'

const props = defineProps<{ language: 'es' | 'en'; callback?: LinkReturn | null }>()
const emit = defineEmits<{ linked: []; consumed: []; changed: []; password: [available: boolean] }>()
const t = (key: string, provider?: ExternalProvider | null) => ((messages[props.language] as Record<string, string>)[key] || key).replace('{provider}', provider ? externalNames[provider] : '')
type Action = { kind: 'link' | 'unlink'; provider: ExternalProvider } | { kind: 'password'; provider: null }
const status = ref<AccessStatus>(), action = ref<Action>(), busy = ref(false), failure = ref(''), notice = ref('')
const password = ref(''), newPassword = ref(''), code = ref(''), recovery = ref(false)
const heading = ref<HTMLElement>(), form = ref<HTMLElement>()
let active = true

const fail = (error: unknown) => {
  const { key, wait } = accessFailure(error)
  failure.value = t(key).replace('{seconds}', wait)
}
function clear() { password.value = ''; newPassword.value = ''; code.value = ''; recovery.value = false }
async function refresh() {
  const value = await accessStatus()
  if (!active) return
  status.value = value
  emit('password', value.password)
}
async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; failure.value = ''; notice.value = ''
  try { await task() } catch (error) { if (active) fail(error) }
  finally { clear(); busy.value = false }
}
// The form replaces the button that opened it and vice versa, so keep the focus inside the card.
async function open(next: Action) {
  clear(); failure.value = ''; notice.value = ''
  action.value = next
  await nextTick()
  form.value?.querySelector<HTMLElement>('input, button')?.focus()
}
async function dismiss() { clear(); action.value = undefined; await nextTick(); heading.value?.focus() }
function submit() {
  const current = action.value
  if (!current) return
  return run(async () => {
    const proof: AccessProof = { ...(status.value?.password ? { currentPassword: password.value } : {}), ...(status.value?.mfa ? { code: code.value, recovery: recovery.value } : {}) }
    if (current.kind === 'link') {
      const url = await startLink(current.provider, proof)
      if (!active) return
      markLink(current.provider)
      window.location.assign(url)
      return
    }
    if (current.kind === 'unlink') await unlinkMethod(current.provider, proof)
    else await addPassword(newPassword.value, proof)
    if (!active) return
    emit('changed')
    action.value = undefined
    await refresh()
    notice.value = t(current.kind === 'unlink' ? 'accessUnlinked' : 'accessPasswordAdded', current.provider)
    await nextTick()
    heading.value?.focus()
  })
}
onMounted(() => run(async () => {
  const callback = props.callback
  emit('consumed')
  let failed: unknown
  if (callback) {
    try { await finishLink(callback); emit('linked') } catch (error) { failed = error }
  }
  await refresh()
  if (failed) throw failed
  if (callback) notice.value = t('accessLinked', callback.provider)
}))
onUnmounted(() => { active = false; clear() })
</script>

<template>
  <section class="content-card sugar-ui">
    <h2 ref="heading" tabindex="-1">{{ t('accessTitle') }}</h2>
    <p class="hint">{{ t('accessHint') }}</p>
    <p v-if="failure" class="message error" role="alert">{{ failure }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <form v-if="action && status" ref="form" @submit.prevent="submit">
      <fieldset :disabled="busy" class="form-stack">
        <legend>{{ t(action.kind === 'link' ? 'accessLinkTitle' : action.kind === 'unlink' ? 'accessUnlinkTitle' : 'accessAddPassword', action.provider) }}</legend>
        <p v-if="action.kind === 'link' && action.provider !== 'x'" class="hint">{{ t('providerProfileHint') }}</p>
        <p v-if="action.kind === 'unlink'" class="hint">{{ t(action.provider === 'github' ? 'accessUnlinkGithub' : 'accessUnlinkHint') }}</p>
        <p v-if="!status.password && !status.recent" class="hint">{{ t('accessRecentRequired') }}</p>
        <TextField v-if="status.password" v-model="password" :label="t('currentPassword')" type="password" autocomplete="current-password" maxlength="1024" required />
        <template v-if="action.kind === 'password'">
          <TextField v-model="newPassword" :label="t('newPassword')" type="password" autocomplete="new-password" minlength="12" maxlength="72" required />
          <p class="hint">{{ t('registrationPasswordHint') }}</p>
        </template>
        <template v-if="status.mfa">
          <CheckField v-model="recovery" :label="t('mfaUseRecovery')" />
          <TextField v-model="code" :label="t(recovery ? 'mfaRecoveryCode' : 'mfaCode')" :inputmode="recovery ? 'text' : 'numeric'" autocomplete="one-time-code" :maxlength="recovery ? 64 : 6" spellcheck="false" required />
        </template>
        <div class="header-actions">
          <UButton type="submit" :color="action.kind === 'unlink' ? 'error' : 'primary'">{{ t(action.kind === 'link' ? 'externalContinue' : action.kind === 'unlink' ? 'accessUnlink' : 'accessAddPassword', action.provider) }}</UButton>
          <UButton color="neutral" variant="outline" @click="dismiss">{{ t('cancel') }}</UButton>
        </div>
      </fieldset>
    </form>
    <ul v-else-if="status" class="access-methods">
      <li>
        <div><strong>{{ t('accessPassword') }}</strong><small>{{ t(status.password ? 'accessConnected' : 'accessNoPassword') }}</small></div>
        <UButton v-if="!status.password" color="neutral" variant="outline" :disabled="busy" @click="open({ kind: 'password', provider: null })">{{ t('accessAddPassword') }}</UButton>
      </li>
      <li v-for="method in status.methods" :key="method.provider">
        <div>
          <strong>{{ externalNames[method.provider] }}</strong>
          <small>{{ method.linkedAt ? t('accessConnectedOn').replace('{date}', new Date(method.linkedAt).toLocaleDateString(language)) : t('accessNotConnected') }}</small>
          <small v-if="!method.available">{{ t('accessProviderOff') }}</small>
          <small v-else-if="method.linkedAt && !method.removable">{{ t('accessLastMethod') }}</small>
        </div>
        <UButton v-if="!method.linkedAt" color="neutral" variant="outline" :disabled="busy" :aria-label="t('accessLinkTitle', method.provider)" @click="open({ kind: 'link', provider: method.provider })">{{ t('accessLink') }}</UButton>
        <UButton v-else-if="method.removable" color="error" variant="outline" :disabled="busy" :aria-label="t('accessUnlinkTitle', method.provider)" @click="open({ kind: 'unlink', provider: method.provider })">{{ t('accessUnlink') }}</UButton>
      </li>
    </ul>
    <UButton v-else variant="link" :disabled="busy" @click="run(refresh)">{{ t('retry') }}</UButton>
  </section>
</template>

<style>
.access-methods { list-style: none; margin: 0; padding: 0; }
.access-methods li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 0; }
.access-methods li + li { border-top: 1px solid var(--border); }
.access-methods small { display: block; margin-top: 3px; color: var(--muted); font-size: 13px; }
</style>
