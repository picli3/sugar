<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import CheckField from './CheckField.vue'
import SelectField from './SelectField.vue'
import TextField from './TextField.vue'
import { aiApi, aiMessages, type AiConfig } from './ai'
const emit = defineEmits<{ tested: [] }>()
const props = defineProps<{ language: 'es' | 'en' }>()
const t = (key: string) => (aiMessages[props.language] as Record<string,string>)[key] || key
const config = ref<AiConfig>({ provider: 'deepseek', model: 'deepseek-flash', enabled: false, tokenConfigured: false, encryptionReady: false })
const savedProvider = ref('deepseek')
const token = ref(''), busy = ref(false), error = ref(''), message = ref(''), loaded = ref(false), saved = ref('')
const dirty = computed(() => !!token.value || JSON.stringify(config.value) !== saved.value)
async function run(fn: () => Promise<void>) { busy.value = true; error.value = ''; message.value = ''; try { await fn() } catch(e) { error.value = e instanceof Error ? e.message : 'aiNetworkError' } finally { busy.value = false } }
function accept(c: AiConfig) { config.value = c; saved.value = JSON.stringify(c); savedProvider.value = c.provider; token.value = ''; loaded.value = true }
const providerChanged = computed(() => loaded.value && config.value.provider !== savedProvider.value)
// A new provider starts from its suggested model, if any; the previous key is never reused (#30).
function chooseProvider(id: string) { config.value = { ...config.value, provider: id, model: config.value.providers?.find(p => p.id === id)?.defaultModel || '' } }
const providers = computed(() => (config.value.providers || []).map(p => ({ value: p.id, label: p.label })))
onMounted(() => run(async () => accept(await aiApi('/ai'))))
async function save(removeToken = false) { await run(async () => { accept(await aiApi('/ai', 'PUT', { provider: config.value.provider, model: config.value.model, enabled: removeToken ? false : config.value.enabled, token: removeToken ? '' : token.value, removeToken })); message.value = t('aiSave') + ' ✓' }) }
async function test() {
  await run(async () => {
    await aiApi('/ai/test', 'POST', { requestId: crypto.randomUUID() })
    message.value = t('aiTestOk')
  })
  // Failed probes can also retain a reservation.
  emit('tested')
}
</script>
<template>
  <section class="content-card sugar-ui ai-settings">
    <h2>{{ t('aiTitle') }}</h2><p class="hint">{{ t('aiConfigHint') }}</p>
    <p v-if="error" class="message error" role="alert">{{ t(error) }}</p><p v-if="message" class="message success" role="status">{{ message }}</p>
    <form @submit.prevent="save()"><fieldset :disabled="busy || !loaded" class="form-stack">
      <SelectField :model-value="config.provider" :items="providers" :label="t('aiProvider')" @update:model-value="chooseProvider" />
      <p v-if="providerChanged" class="hint" role="status">{{ t('aiProviderChanged') }}</p>
      <TextField v-model.trim="config.model" :label="t('aiModelId')" :help="t('aiModelHint')" maxlength="128" autocomplete="off" spellcheck="false" required />
      <TextField v-model="token" :label="t('aiToken')" :help="t(config.tokenConfigured ? 'aiTokenSaved' : 'aiTokenEmpty')" type="password" autocomplete="new-password" maxlength="4096" :placeholder="config.tokenConfigured ? '••••••••' : ''" />
      <CheckField v-model="config.enabled" :label="t('aiEnabled')" />
      <div class="ai-actions"><UButton type="submit">{{ t('aiSave') }}</UButton><UButton color="neutral" variant="outline" :disabled="!config.tokenConfigured || dirty" @click="test">{{ t('aiTest') }}</UButton><UButton v-if="config.tokenConfigured" color="error" variant="ghost" @click="save(true)">{{ t('aiRemoveToken') }}</UButton></div>
    </fieldset></form>
    <p v-if="loaded && !config.encryptionReady" class="message error">{{ t('aiKeyMissing') }}</p><p class="hint">{{ t('aiEncryptionHint') }}</p>
  </section>
</template>
