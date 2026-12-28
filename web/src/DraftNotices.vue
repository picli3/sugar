<script setup lang="ts">
import { computed } from 'vue'
import { messages } from './i18n'
import type { Draft } from './drafts'
import type { MergeConflict } from './diagramMerge'
import { conflictText, mergeLabels, mergeText, type ConflictReason } from './revisionMerge'
import { resolutionLabels } from './resolutionText'
import HelpLink from './HelpLink.vue'

// Recovery and conflict decisions are always explicit (#27). Only changes that don't collide are
// combined (#100); with a `reason`, this says why that was not possible and what collided.
type Conflict = { revision: number; optional?: boolean; reason?: ConflictReason; conflicts?: MergeConflict[]; message?: string }
const props = defineProps<{ language: 'es' | 'en'; draft: Draft | null; revision: number; conflict: Conflict | null; busy: boolean; unapplied?: boolean }>()
const shownConflicts = 5
const collisions = computed(() => props.conflict?.conflicts || [])
// These still have three documents to compare, so each difference can be decided (#101).
const resolvable = computed(() => ['conflicts', 'rules', 'race'].includes(props.conflict?.reason || ''))
const emit = defineEmits<{ resolve: []; recover: []; discard: []; keepMine: []; loadServer: []; downloadMine: []; cancel: [] }>()
const t = (key: string, values: Record<string, string | number> = {}) => Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), (messages[props.language] as Record<string, string>)[key] || key)
const when = computed(() => props.draft ? new Date(props.draft.savedAt).toLocaleString(props.language, { dateStyle: 'medium', timeStyle: 'short' }) : '')
</script>

<template>
  <div v-if="conflict" class="draft-notice conflict" role="alert">
    <strong>{{ conflict.reason ? mergeLabels[language].title : t('conflictTitle') }}</strong>
    <p>{{ conflict.reason ? mergeText(conflict.reason, language, { revision: conflict.revision }) : t('conflictBody', { revision: conflict.revision }) }}</p>
    <p v-if="conflict.message">{{ conflict.message }}</p>
    <ul v-if="collisions.length">
      <li v-for="(item, index) in collisions.slice(0, shownConflicts)" :key="index">{{ conflictText(item, language) }}</li>
      <li v-if="collisions.length > shownConflicts">{{ mergeText('more', language, { count: collisions.length - shownConflicts }) }}</li>
    </ul>
    <p class="conflict-warning">{{ t('conflictWarning') }}</p>
    <p v-if="unapplied" class="hint">{{ t('unappliedYaml') }}</p>
    <div class="draft-actions">
      <button v-if="resolvable" class="primary" type="button" aria-haspopup="dialog" :disabled="busy || unapplied" @click="emit('resolve')">{{ resolutionLabels[language].open }}</button>
      <button :class="resolvable ? 'secondary' : 'primary'" type="button" :disabled="busy || unapplied" @click="emit('keepMine')">{{ t('conflictKeepMine') }}</button>
      <button class="secondary" type="button" :disabled="busy" @click="emit('downloadMine')">{{ t('conflictDownload') }}</button>
      <button class="text-danger" type="button" :disabled="busy" @click="emit('loadServer')">{{ t('conflictLoadServer') }}</button>
      <button v-if="conflict.optional" class="secondary" type="button" :disabled="busy" @click="emit('cancel')">{{ t('conflictCancel') }}</button>
      <HelpLink topic="drafts" :language="language" variant="text" />
    </div>
  </div>
  <div v-else-if="draft" class="draft-notice" role="region" :aria-label="t('draftTitle')" aria-live="polite">
    <strong>{{ t('draftTitle') }}</strong>
    <p>{{ t('draftBody', { date: when }) }}</p>
    <p v-if="draft.baseRevision !== revision" class="hint">{{ t('draftOutdated', { base: draft.baseRevision, revision }) }}</p>
    <div class="draft-actions">
      <button class="primary" type="button" :disabled="busy" @click="emit('recover')">{{ t('draftRecover') }}</button>
      <button class="secondary" type="button" :disabled="busy" @click="emit('discard')">{{ t('draftDiscard') }}</button>
      <HelpLink topic="drafts" :language="language" variant="text" />
    </div>
  </div>
</template>

<style scoped>
.draft-notice { position: fixed; z-index: 60; top: 84px; left: 50%; transform: translateX(-50%); width: min(620px, calc(100vw - 32px)); max-height: calc(100dvh - 100px); overflow-y: auto; overscroll-behavior: contain; background: var(--surface); color: var(--text); border: 1px solid var(--border); border-left: 4px solid var(--accent); border-radius: 12px; padding: 14px 16px; box-shadow: 0 12px 30px rgb(0 0 0 / 18%); display: grid; gap: 6px; }
.draft-notice.conflict { border-left-color: var(--danger); }
.draft-notice p { margin: 0; overflow-wrap: anywhere; }
.draft-notice ul { margin: 0; padding-left: 20px; max-height: 30vh; overflow-y: auto; overflow-wrap: anywhere; list-style: disc; }
.conflict-warning { font-weight: 600; }
.draft-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
</style>
