<script setup lang="ts">
import NewsEditor from './NewsEditor.vue'
import NewsPreferences from './NewsPreferences.vue'
import PublicProfileSettings from './PublicProfileSettings.vue'
import AccountDataSettings from './AccountDataSettings.vue'
import AccountEmailSettings from './AccountEmailSettings.vue'
import MfaSettings from './MfaSettings.vue'
import GithubSettings from './GithubSettings.vue'
import SessionsPanel from './SessionsPanel.vue'
import MailSettings from './MailSettings.vue'
import AiSettings from './AiSettings.vue'
import AiQuotaSettings from './AiQuotaSettings.vue'
import TotalStoragePanel from './TotalStoragePanel.vue'
import DocumentStoragePanel from './DocumentStoragePanel.vue'
import AuditPanel from './AuditPanel.vue'
import ImageStoragePanel from './ImageStoragePanel.vue'
import { computed, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import UInput from '@nuxt/ui/components/Input.vue'
import USelect from '@nuxt/ui/components/Select.vue'
import {
  NewspaperIcon, BellIcon, UserCircleIcon, ShieldCheckIcon, CodeBracketIcon, LockClosedIcon, EnvelopeIcon,
  SparklesIcon, CircleStackIcon, ClipboardDocumentListIcon, MoonIcon, SunIcon,
} from '@heroicons/vue/24/outline'
import { messages, settingsLabels } from './i18n'
import type { User } from './types'
import type { GithubCallback } from './github'
import { settingsGroups, type SettingsSection } from './settingsSections'
import HelpLinks from './HelpLinks.vue'
import { settingsHelp } from './helpTopics'

const props = defineProps<{ user: User; busy: boolean; callback: GithubCallback | null; sessionEpoch: number }>()
const emit = defineEmits<{
  saved: [name: string | null]
  closed: []
  privacy: []
  consumed: []
  mfa: []
  preference: [field: 'theme' | 'language', value: string]
  password: [current: string, replacement: string]
}>()
const lang = computed(() => props.user.language)
const admin = computed(() => props.user.role === 'Admin')
const labels = computed(() => settingsLabels[lang.value])
const text = computed(() => messages[lang.value])
const icons = {
  news: NewspaperIcon, notifications: BellIcon, profile: UserCircleIcon, security: ShieldCheckIcon, github: CodeBracketIcon, privacy: LockClosedIcon,
  mail: EnvelopeIcon, ai: SparklesIcon, storage: CircleStackIcon, audit: ClipboardDocumentListIcon,
}
const groups = computed(() => settingsGroups(admin.value))
const options = computed(() => {
  const sections = (['personal', 'administration'] as const).filter(group => groups.value[group].length)
  return sections.map(group => [
    { type: 'label' as const, label: labels.value[group] },
    ...groups.value[group].map(value => ({ value, label: labels.value[value] })),
  ])
})
const currentPassword = ref('')
const newPassword = ref('')
const aiQuotas = ref<InstanceType<typeof AiQuotaSettings>>()
const active = ref<SettingsSection>(props.callback ? 'github' : 'profile')
// Mount each group on first visit. Keep drafts and one-time MFA codes when switching groups.
const visited = ref(new Set([active.value]))
const page = ref<HTMLElement>()
function selectSection(value: string) {
  const section = Object.values(groups.value).flat().find(key => key === value)
  if (!section) return
  visited.value.add(section)
  active.value = section
  page.value?.closest('main')?.scrollTo({ top: 0 })
}
</script>

<template>
  <div ref="page" class="settings-page">
    <header>
      <div class="eyebrow">{{ text.preferences }}</div>
      <h1 class="font-display text-3xl font-bold tracking-tight">{{ text.settings }}</h1>
    </header>
    <div class="settings-layout">
      <nav class="settings-index sugar-ui" :aria-label="labels.section">
        <template v-for="(sections, group) in groups" :key="group">
          <div v-if="sections.length">
            <h2>{{ labels[group] }}</h2>
            <UButton v-for="section in sections" :key="section" block :variant="active === section ? 'soft' : 'ghost'"
              :color="active === section ? 'primary' : 'neutral'" :aria-current="active === section ? 'page' : undefined"
              class="min-h-11 justify-start gap-3 text-left whitespace-normal" @click="selectSection(section)">
              <component :is="icons[section]" class="size-5 shrink-0" aria-hidden="true" />
              {{ labels[section] }}
            </UButton>
          </div>
        </template>
      </nav>
      <div class="settings-picker sugar-ui">
        <USelect :model-value="active" :items="options" :aria-label="labels.section" :portal="false"
          class="min-h-12 w-full" size="xl" :ui="{ item: 'min-h-11', content: 'max-h-[55dvh]' }"
          @update:model-value="selectSection">
          <template #leading><component :is="icons[active]" class="size-5 text-primary" aria-hidden="true" /></template>
        </USelect>
      </div>
      <div class="settings-body" role="region" :aria-label="labels[active]">
        <HelpLinks :topics="settingsHelp[active]" :language="lang" />
        <div v-if="visited.has('profile')" v-show="active === 'profile'" class="settings-block">
          <section class="content-card sugar-ui">
            <h2>{{ labels.appearance }}</h2>
            <div class="settings-pairs">
              <fieldset>
                <legend>{{ text.theme }}</legend>
                <div class="settings-choice">
                  <UButton v-for="theme in (['light', 'dark'] as const)" :key="theme" :aria-pressed="user.theme === theme"
                    :disabled="busy" :variant="user.theme === theme ? 'soft' : 'ghost'" :color="user.theme === theme ? 'primary' : 'neutral'"
                    @click="emit('preference', 'theme', theme)">
                    <component :is="theme === 'light' ? SunIcon : MoonIcon" class="size-5" aria-hidden="true" />{{ text[theme] }}
                  </UButton>
                </div>
              </fieldset>
              <fieldset>
                <legend>{{ text.language }}</legend>
                <div class="settings-choice">
                  <UButton v-for="locale in ['es', 'en']" :key="locale" :aria-pressed="lang === locale" :disabled="busy"
                    :variant="lang === locale ? 'soft' : 'ghost'" :color="lang === locale ? 'primary' : 'neutral'"
                    @click="emit('preference', 'language', locale)">{{ locale === 'es' ? 'Español' : 'English' }}</UButton>
                </div>
              </fieldset>
            </div>
          </section>
          <div class="settings-pairs">
            <PublicProfileSettings :language="lang" :display-name="user.display_name" @saved="emit('saved', $event)" />
            <AccountEmailSettings :language="lang" />
          </div>
        </div>
        <div v-if="visited.has('security')" v-show="active === 'security'" class="settings-block">
          <section class="content-card sugar-ui">
            <h2>{{ text.changePassword }}</h2>
            <form @submit.prevent="emit('password', currentPassword, newPassword)">
              <div class="settings-pairs">
                <div>
                  <label for="current-password">{{ text.currentPassword }}</label>
                  <UInput id="current-password" v-model="currentPassword" type="password" required autocomplete="current-password"
                    :disabled="busy" class="w-full" :ui="{ base: 'min-h-11 text-base' }" />
                </div>
                <div>
                  <label for="new-password">{{ text.newPassword }} (12+)</label>
                  <UInput id="new-password" v-model="newPassword" type="password" required autocomplete="new-password"
                    minlength="12" :disabled="busy" class="w-full" :ui="{ base: 'min-h-11 text-base' }" />
                </div>
              </div>
              <UButton type="submit" class="mt-4 min-h-11" :disabled="busy">{{ labels.savePassword }}</UButton>
            </form>
          </section>
          <MfaSettings :admin="admin" :language="lang" @changed="emit('mfa')" />
          <SessionsPanel :key="sessionEpoch" :language="lang" />
        </div>
        <div v-if="visited.has('github')" v-show="active === 'github'" class="settings-block">
          <GithubSettings :key="sessionEpoch" :language="lang" :callback="callback" @consumed="emit('consumed')" />
        </div>
        <div v-if="visited.has('privacy')" v-show="active === 'privacy'" class="settings-block">
          <section class="content-card">
            <h2>{{ text.privacyHelp }}</h2>
            <p class="hint">{{ text.privacyHelpHint }}</p>
            <button class="secondary" type="button" @click="emit('privacy')">{{ text.privacyHelp }}</button>
          </section>
          <AccountDataSettings :language="lang" :email="user.email" :admin="admin" @closed="emit('closed')" />
        </div>
        <div v-if="visited.has('notifications')" v-show="active === 'notifications'" class="settings-block">
          <NewsPreferences :language="lang" />
        </div>
        <div v-if="visited.has('storage')" v-show="active === 'storage'" class="settings-block storage-settings">
          <TotalStoragePanel v-if="admin" :language="lang" />
          <DocumentStoragePanel :admin="admin" :language="lang" />
          <ImageStoragePanel :admin="admin" :language="lang" />
        </div>
        <template v-if="admin">
          <div v-if="visited.has('news')" v-show="active === 'news'" class="settings-block"><NewsEditor :language="lang" /></div>
          <div v-if="visited.has('mail')" v-show="active === 'mail'" class="settings-block mail-settings">
            <MailSettings :language="lang" />
          </div>
          <div v-if="visited.has('ai')" v-show="active === 'ai'" class="settings-block">
            <AiSettings :language="lang" @tested="aiQuotas?.refreshUsage()" />
            <AiQuotaSettings ref="aiQuotas" :language="lang" />
          </div>
          <div v-if="visited.has('audit')" v-show="active === 'audit'" class="settings-block">
            <AuditPanel :language="lang" />
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style>
.settings-page {
  width: min(100%, 1280px);
  margin-inline: auto;
  padding: clamp(16px, 3.5vw, 44px);
  container: settings / inline-size;
}
.settings-page > header { margin-bottom: 24px; }
.settings-page h1 { margin-top: 6px; }
.settings-layout { display: grid; grid-template-columns: 232px minmax(0, 1fr); gap: 28px; align-items: start; }
.settings-index { position: sticky; top: 20px; max-height: calc(100dvh - 120px); overflow-y: auto; padding: 4px; }
.settings-index h2 { color: var(--muted); font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; margin: 0 10px 8px; }
.settings-index div + div { border-top: 1px solid var(--border); padding-top: 20px; margin-top: 18px; }
.settings-index button + button { margin-top: 3px; }
.settings-picker { display: none; }
.settings-body { min-width: 0; container: panels / inline-size; }
.settings-block, .settings-pairs { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; align-items: start; }
.settings-block .content-card { margin: 0; min-width: 0; padding: clamp(16px, 3cqi, 26px); overflow-wrap: anywhere; font-size: 14px; }
.settings-block .content-card h2 { margin: 0 0 14px; line-height: 1.3; }
.settings-block p { margin-block: 8px; }
.settings-block .hint { font-size: 14px; line-height: 1.55; }
.settings-block fieldset { min-width: 0; }
.settings-block label, .settings-block legend { display: block; font-size: 14px; font-weight: 600; color: var(--text); margin: 0 0 7px; }
.settings-block .content-card:not(.sugar-ui) label { margin: 16px 0; min-width: 0; }
.settings-block .content-card:not(.sugar-ui) :is(input:not([type=checkbox]), select) {
  display: block;
  min-width: 0;
  width: 100%;
  min-height: 44px;
  margin-top: 6px;
  font-size: 16px;
  font-weight: 400;
}
.settings-block :is(input, select):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.settings-block .content-card label:has(input[type=checkbox]) { display: flex; gap: 10px; align-items: center; min-height: 44px; }
.settings-block .content-card input[type=checkbox] { margin: 0; flex: none; width: 20px; height: 20px; }
.settings-block :is(button, a.secondary, summary) { min-height: 44px; max-width: 100%; white-space: normal; }
.settings-block a.secondary { align-items: center; justify-content: center; }
.settings-block .history-item small { font-size: 13px; }
.settings-block .header-actions { margin-top: 14px; }
.settings-choice { display: flex; gap: 4px; padding: 4px; border-radius: 10px; background: var(--surface2); }
.settings-choice button { flex: 1; justify-content: center; }
.settings-choice button[aria-pressed=true] { background: var(--surface); box-shadow: 0 1px 4px #0001; }
.settings-block.storage-settings form { margin-bottom: 12px; }
@container settings (max-width: 850px) {
  .settings-layout { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .settings-index { display: none; }
  .settings-block :is(input, select, button, a, summary) { scroll-margin-top: 76px; }
  .settings-picker { display: block; position: sticky; top: 0; z-index: 5; padding-block: 8px; background: var(--bg); }
}
@container panels (min-width: 650px) {
  .settings-pairs, .settings-block.storage-settings fieldset, .settings-block.mail-settings form,
  .settings-block .ai-settings fieldset:has(input[type=number]) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    align-items: end;
  }
  .settings-pairs { align-items: stretch; }
  .settings-block.storage-settings fieldset, .settings-block.mail-settings form, .settings-block .ai-settings fieldset:has(input[type=number]) { margin-top: 18px; }
  .settings-block.storage-settings .content-card fieldset label, .settings-block.mail-settings .content-card form label,
  .settings-block .ai-settings fieldset:has(input[type=number]) label { margin: 0; }
  .settings-block.storage-settings fieldset button, .settings-block.mail-settings form > :not(label),
  .settings-block.mail-settings label:has(input[type=password], input[type=checkbox]), .settings-block .ai-actions {
    grid-column: 1 / -1;
    justify-self: start;
  }
}
@container panels (max-width: 480px) {
  .settings-block { gap: 14px; }
  .settings-block :is(button:not(.settings-choice button), a.secondary) { width: 100%; justify-content: center; }
  .settings-block .header-actions { display: grid; grid-template-columns: minmax(0, 1fr); }
}
</style>
