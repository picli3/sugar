<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDownTrayIcon, ArrowPathIcon } from '@heroicons/vue/24/outline'
import { revisionLabels, revisionText, type RemoteRevision } from './revisionSync'

// Sits next to the save cloud (#99). It never replaces own changes: the button only opens the decision.
const props = defineProps<{ language: 'es' | 'en'; remote: RemoteRevision | null; denied: boolean; updated: number | null; busy: boolean }>()
const emit = defineEmits<{ sync: []; download: [] }>()
const text = computed(() => revisionLabels[props.language])
const message = computed(() => props.denied ? text.value.denied : props.remote ? revisionText(props.remote, props.language) : '')
const spoken = computed(() => props.denied ? text.value.deniedHint : message.value ||
  (props.updated ? text.value.updated.replace('{revision}', String(props.updated)) : ''))
const action = computed(() => props.denied ? text.value.download : text.value.sync)
</script>

<template>
  <span class="sr-only" role="status" aria-atomic="true">{{ spoken }}</span>
  <button v-if="message" type="button" class="revision-notice" :class="{ denied }" :disabled="busy"
    :title="(denied ? text.deniedHint : message) + ' · ' + action" :aria-label="message + ' · ' + action"
    @click="denied ? emit('download') : emit('sync')">
    <component :is="denied ? ArrowDownTrayIcon : ArrowPathIcon" class="ui-icon" aria-hidden="true" />
    <span class="revision-message">{{ message }}</span>
    <strong>{{ action }}</strong>
  </button>
</template>

<style scoped>
.revision-notice { display: inline-flex; flex: none; align-items: center; gap: 8px; min-width: 44px; height: 44px; padding: 0 12px; font-size: 13px; color: var(--text); background: var(--accent-deep); border: 1px solid var(--accent); border-radius: 10px; cursor: pointer; }
.revision-notice.denied { background: var(--surface); border-color: var(--danger); }
.revision-notice .ui-icon { flex: none; color: var(--accent); }
.revision-notice.denied .ui-icon { color: var(--danger); }
.revision-message { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 1400px) { .revision-message { display: none; } }
@media (max-width: 640px) {
  .revision-notice { justify-content: center; width: 44px; padding: 0; }
  .revision-notice strong { display: none; }
}
</style>
