<script setup lang="ts">
import { onMounted, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import AuthorAvatar from './AuthorAvatar.vue'
import { sessionRequest } from './sessionRequest'
import { messages } from './i18n'

const props = defineProps<{ language: 'es' | 'en'; displayName: string | null | undefined }>()
const emit = defineEmits<{ changed: [] }>()
const t = (key: string) => (messages[props.language] as Record<string, string>)[key] || key
const input = ref<HTMLInputElement>()
const saved = ref<string | null>(null), chosen = ref<{ mime: string; url: string } | null>(null)
const busy = ref(true), error = ref(''), notice = ref('')

async function request(method: 'GET' | 'PUT' | 'DELETE', body?: object) {
  busy.value = true; error.value = ''; notice.value = ''
  try {
    const response = await sessionRequest('/api/me/avatar', { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw Error(result.error || t('photoFailed'))
    saved.value = result.avatar ?? null
    if (method !== 'GET') emit('changed')
    return true
  } catch (e) { error.value = e instanceof Error ? e.message : t('photoFailed'); return false }
  finally { busy.value = false }
}
onMounted(() => request('GET'))

async function choose(event: Event) {
  const field = event.target as HTMLInputElement, file = field.files?.[0]
  field.value = ''
  if (!file) return
  error.value = ''; notice.value = ''
  try {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1_000_000) throw Error()
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result)); reader.onerror = reject
      reader.readAsDataURL(file)
    })
    const image = new Image()
    image.src = url
    await image.decode()
    chosen.value = { mime: file.type, url }
  } catch { error.value = t('photoInvalid') }
}
async function save() {
  if (!chosen.value || busy.value) return
  if (await request('PUT', { mime: chosen.value.mime, data: chosen.value.url.split(',')[1] })) { chosen.value = null; notice.value = t('photoSaved') }
}
async function remove() {
  if (!busy.value && await request('DELETE')) notice.value = t('photoRemoved')
}
</script>

<template>
  <div class="profile-photo" role="group" :aria-label="t('profilePhoto')">
    <AuthorAvatar :name="displayName" :image="chosen?.url || saved" />
    <div>
      <strong>{{ t('profilePhoto') }}</strong>
      <p class="hint">{{ t(chosen ? 'photoPreviewHint' : 'profilePhotoHint') }}</p>
      <input ref="input" type="file" hidden accept="image/png,image/jpeg,image/webp" @change="choose">
      <div class="photo-actions">
        <template v-if="chosen">
          <UButton :disabled="busy" @click="save">{{ t('photoSave') }}</UButton>
          <UButton color="neutral" variant="outline" :disabled="busy" @click="chosen = null">{{ t('cancel') }}</UButton>
        </template>
        <template v-else>
          <UButton color="neutral" variant="outline" :disabled="busy" @click="input?.click()">{{ t(saved ? 'photoReplace' : 'photoAdd') }}</UButton>
          <UButton v-if="saved" color="error" variant="outline" :disabled="busy" @click="remove">{{ t('photoRemove') }}</UButton>
        </template>
      </div>
      <p v-if="error" class="message error" role="alert">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
    </div>
  </div>
</template>

<style scoped>
.profile-photo { --avatar-size: 72px; display: flex; align-items: flex-start; gap: 16px; margin: 0 0 20px; }
.profile-photo > div { min-width: 0; flex: 1; }
.profile-photo .hint { margin: 4px 0 10px; }
.photo-actions { display: flex; flex-wrap: wrap; gap: 8px; }
@media (max-width: 480px) { .profile-photo { --avatar-size: 56px; gap: 12px; } }
</style>
