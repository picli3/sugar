<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { ArrowDownTrayIcon, MapPinIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { resolvedState, type ConflictGroup, type ConflictItem, type Resolution, type Target } from './conflictResolution'
import { changeText, conflictNotes, conflictTitle, issueText, levelChecks, resolutionLabels, resolutionText, versionLines, type Version } from './resolutionText'
import { publicAuthor } from './revisionSync'
import type { Side } from './diagramMerge'
import HelpLink from './HelpLink.vue'

// Decides only what could not be combined (#101). It writes nothing: every action is confirmed here and
// done by the editor, which keeps the decisions while this is closed.
const props = defineProps<{ language: 'es' | 'en'; open: boolean; resolution: Resolution<{ revision: number }>; busy: boolean; me?: string | null; notice?: string; refused?: string; error?: string }>()
const emit = defineEmits<{ decide: [key: string, side?: Side]; close: []; save: []; review: []; download: []; locate: [target: Target] }>()
const modal = ref<HTMLDialogElement>(), heading = ref<HTMLElement>(), status = ref<HTMLElement>()
const t = computed(() => resolutionLabels[props.language])
const resolved = computed(() => resolvedState(props.resolution))
const docs = computed(() => ({ base: props.resolution.base, local: props.resolution.local, remote: props.resolution.remote }))
const checks = computed(() => levelChecks(resolved.value.items, resolved.value, props.language))
const groups = computed(() => (['project', 'block', 'connection', 'annotation'] as ConflictGroup[])
  .map(name => ({ name, items: resolved.value.items.filter(item => item.group === name) })).filter(group => group.items.length))
const count = (side: Side) => resolved.value.automatic.filter(change => change.side === side).length
const pendingText = computed(() => {
  const { pending } = resolved.value
  return pending === 1 ? t.value.pendingOne : pending ? resolutionText('pending', props.language, { count: pending }) : t.value.decided
})
const origins = computed<Record<Version, string>>(() => {
  const { baseRevision, server } = props.resolution, author = publicAuthor(props.resolution.author), me = publicAuthor(props.me)
  return {
    base: 'v' + baseRevision,
    local: [me, t.value.unsaved].filter(Boolean).join(' · '),
    remote: ['v' + server.revision, author && resolutionText('savedBy', props.language, { author })].filter(Boolean).join(' · '),
  }
})
const versions: { version: Version; title: 'original' | 'mine' | 'theirs'; action?: 'keepMine' | 'useServer' }[] = [
  { version: 'base', title: 'original' }, { version: 'local', title: 'mine', action: 'keepMine' }, { version: 'remote', title: 'theirs', action: 'useServer' },
]
const choose = (item: ConflictItem, version: Version) => { if (version !== 'base') emit('decide', item.key, version) }
// The undo button disappears when it is used, so the focus goes to the choices it belongs to.
function undo(item: ConflictItem, event: MouseEvent) {
  const article = (event.currentTarget as HTMLElement).closest('article')
  emit('decide', item.key)
  nextTick(() => article?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus())
}
function show(open: boolean) {
  const dialog = modal.value
  if (!dialog) return
  if (!open) return dialog.close()
  if (!dialog.open) dialog.showModal()
  heading.value?.focus()
}
const close = () => { if (!props.busy) emit('close') }
onMounted(() => { if (props.open) show(true) })
watch(() => props.open, show, { flush: 'post' })
// A newer revision or a refusal changes what is on screen: go to the message instead of staying below.
watch(() => [props.notice, props.refused, props.error], (now, before) => {
  if (props.open && now.some((text, index) => text && text !== before[index])) nextTick(() => status.value?.focus())
})
// The browser can close a dialog without asking when Escape is pressed twice.
const closed = () => { if (props.open) emit('close') }
</script>

<template>
  <dialog ref="modal" class="resolver" aria-labelledby="resolver-title" aria-describedby="resolver-intro" :aria-busy="busy" @cancel.prevent="close" @close="closed">
    <header>
      <h2 id="resolver-title" ref="heading" tabindex="-1">{{ t.title }}</h2>
      <p class="progress" role="status" aria-atomic="true">{{ busy ? t.busy : pendingText }}</p>
      <button type="button" class="secondary close" :disabled="busy" :aria-label="t.close" :title="t.close" @click="close"><XMarkIcon class="ui-icon" aria-hidden="true" /></button>
    </header>

    <div class="resolver-body">
      <div v-if="notice || refused || error" ref="status" class="message" tabindex="-1" role="alert">
        <p v-if="notice">{{ notice }}</p>
        <p v-if="refused"><strong>{{ t.refused }}</strong> {{ refused }}</p>
        <p v-if="error">{{ error }}</p>
        <p v-if="refused">{{ t.problemsHint }}</p>
      </div>
      <p id="resolver-intro">{{ t.intro }}</p>
      <p v-if="!resolved.automatic.length">{{ t.automaticNone }}</p>
      <details v-else>
        <summary>{{ resolutionText('automatic', language, { mine: count('local'), theirs: count('remote') }) }} {{ t.showAutomatic }}</summary>
        <ul>
          <li v-for="(change, index) in resolved.automatic" :key="index"><b>{{ change.side === 'local' ? t.yours : t.server }}</b> · {{ changeText(change, language) }}</li>
        </ul>
      </details>

      <section v-for="group in groups" :key="group.name" :aria-labelledby="'resolver-' + group.name">
        <h3 :id="'resolver-' + group.name">{{ t[group.name] }} ({{ group.items.length }})</h3>
        <article v-for="(item, index) in group.items" :key="item.key" :class="{ decided: item.choice }">
          <div class="item-heading">
            <h4>{{ conflictTitle(item, language) }}</h4>
            <span class="state">{{ item.choice ? '✓ ' + (item.choice === 'local' ? t.keepMine : t.useServer) : '? ' + t.undecided }}</span>
          </div>
          <p v-for="(note, line) in conflictNotes(item, language)" :id="`resolver-${group.name}-${index}-note-${line}`" :key="line">{{ note }}</p>
          <fieldset :disabled="busy" :aria-describedby="conflictNotes(item, language).map((_, line) => `resolver-${group.name}-${index}-note-${line}`).join(' ') || undefined">
            <legend class="sr-only">{{ resolutionText('choices', language, { name: conflictTitle(item, language) }) }}</legend>
            <component :is="action ? 'label' : 'div'" v-for="{ version, title, action } in versions" :key="version" class="version" :class="{ chosen: item.choice === version }">
              <span v-if="action" class="choice">
                <input type="radio" :name="`resolver-${group.name}-${index}`" :value="version" :checked="item.choice === version" @change="choose(item, version)">
                <strong>{{ t[action] }}</strong>
                <span v-if="item.choice === version" class="chosen-mark">{{ t.chosen }}</span>
              </span>
              <span class="origin"><b>{{ t[title] }}</b> · {{ origins[version] }}</span>
              <span v-for="(text, line) in versionLines(item, version, docs, language)" :key="line" class="value">{{ text }}</span>
            </component>
          </fieldset>
          <div v-if="checks.get(item.key)" class="levels">
            <b>{{ t.levels }}</b>
            <p v-for="(text, line) in checks.get(item.key)" :key="line">{{ text }}</p>
          </div>
          <div class="item-actions">
            <button v-if="item.target" type="button" class="secondary" :disabled="busy" :aria-label="t.locate + ': ' + conflictTitle(item, language)" @click="emit('locate', item.target)"><MapPinIcon class="ui-icon" aria-hidden="true" /> {{ t.locate }}</button>
            <span v-else-if="item.group !== 'project'">{{ t.notOnBoard }}</span>
            <button v-if="item.choice" type="button" class="secondary" :disabled="busy" :aria-label="t.undo + ': ' + conflictTitle(item, language)" @click="undo(item, $event)">{{ t.undo }}</button>
          </div>
        </article>
      </section>

      <section v-if="!resolved.pending || resolved.issues.length" class="result" aria-labelledby="resolver-result" aria-live="polite">
        <h3 id="resolver-result">{{ t.result }}</h3>
        <template v-if="resolved.issues.length">
          <strong class="problem">⚠ {{ t.problems }}</strong>
          <ul><li v-for="(issue, index) in resolved.issues" :key="index">{{ issueText(issue, language) }}</li></ul>
          <p>{{ t.problemsHint }}</p>
        </template>
        <p v-else>✓ {{ t.ready }}</p>
      </section>
    </div>

    <footer>
      <p id="resolver-save-hint">{{ resolved.pending ? pendingText : resolved.issues.length ? t.problems : resolutionText('saveHint', language, { revision: resolution.server.revision }) }}</p>
      <div class="footer-actions">
        <button type="button" class="primary" :disabled="busy || !resolved.ready" aria-describedby="resolver-save-hint" @click="emit('save')">{{ t.save }}</button>
        <button type="button" class="secondary" :disabled="busy || !resolved.ready" aria-describedby="resolver-save-hint" @click="emit('review')">{{ t.review }}</button>
        <button type="button" class="secondary" :disabled="busy" @click="emit('download')"><ArrowDownTrayIcon class="ui-icon" aria-hidden="true" /> {{ t.download }}</button>
        <button type="button" class="secondary" :disabled="busy" @click="close">{{ t.edit }}</button>
        <HelpLink topic="drafts" :language="language" variant="text" />
      </div>
    </footer>
  </dialog>
</template>

<style scoped>
.resolver { margin: auto; padding: 0; width: min(1040px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); flex-direction: column; overflow: hidden; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 16px; font-size: 14px; line-height: 1.45; overflow-wrap: anywhere; }
.resolver[open] { display: flex; }
.resolver::backdrop { background: #0007; }
header { display: flex; flex: none; align-items: center; gap: 4px 16px; padding: 12px 20px; border-bottom: 1px solid var(--border); }
h2 { font: 700 20px 'Inter', Arial, sans-serif; margin: 0; }
h2:focus, .message:focus { outline: none; }
h3 { font-weight: 700; font-size: 16px; margin: 20px 0 8px; }
h4 { font-weight: 700; margin: 0; min-width: 0; }
p { margin: 4px 0; }
.progress { margin: 0 0 0 auto; font-weight: 600; }
.close { flex: none; width: 44px; height: 44px; padding: 0; }
.resolver-body { flex: 1; min-height: 0; padding: 12px 20px 20px; overflow-y: auto; overscroll-behavior: contain; }
.resolver-body ul { margin: 4px 0; padding-left: 20px; list-style: disc; }
.message { margin-bottom: 12px; padding: 8px 12px; border: 1px solid var(--danger); border-left-width: 4px; border-radius: 10px; }
summary { min-height: 44px; padding: 10px 0; cursor: pointer; font-weight: 600; }
article { margin-top: 10px; padding: 14px; border: 1px solid var(--border); border-left: 4px dashed var(--danger); border-radius: 12px; }
article.decided { border-left: 4px solid var(--accent); }
.item-heading { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; margin-bottom: 4px; }
.state { font-size: 13px; font-weight: 600; }
fieldset { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; min-width: 0; margin: 10px 0 0; padding: 0; border: 0; }
.version { display: flex; flex-direction: column; gap: 4px; min-width: 0; margin: 0; padding: 10px 12px; font-size: 14px; font-weight: 400; color: var(--text); background: var(--surface2); border: 2px solid var(--border); border-radius: 10px; }
label.version { cursor: pointer; }
label.version:hover, .version.chosen { border-color: var(--accent); }
label.version:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.choice { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 28px; }
.choice input { flex: none; width: 20px; height: 20px; margin: 0; padding: 0; accent-color: var(--accent); }
.chosen-mark { padding: 0 8px; font-size: 12px; font-weight: 600; border: 1px solid currentColor; border-radius: 99px; }
.origin { font-size: 13px; color: var(--muted); }
.value { font-variant-numeric: tabular-nums; }
.levels { margin-top: 10px; font-size: 13px; }
.item-actions, .footer-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.item-actions { margin-top: 10px; font-size: 13px; color: var(--muted); }
.item-actions button, .footer-actions button { min-height: 44px; white-space: normal; }
.result { margin-top: 20px; padding-top: 4px; border-top: 1px solid var(--border); }
.problem { color: var(--danger); }
footer { flex: none; padding: 10px 20px 14px; border-top: 1px solid var(--border); }
footer p { margin: 0 0 8px; font-size: 13px; }
/* Narrow screens compare from top to bottom and use the whole height. */
@media (max-width: 760px) {
  .resolver { width: 100vw; max-width: none; height: 100dvh; max-height: none; border: 0; border-radius: 0; }
  header { flex-wrap: wrap; padding: 8px 14px; }
  header h2 { flex: 1; font-size: 18px; }
  .progress { order: 1; width: 100%; margin: 0; }
  .resolver-body { padding: 8px 14px 16px; }
  article { padding: 12px; }
  fieldset { grid-template-columns: minmax(0, 1fr); }
  footer { padding: 8px 14px 10px; }
  .footer-actions { display: grid; grid-template-columns: 1fr 1fr; }
  .footer-actions button { padding: 8px 10px; }
}
/* A short window scrolls as one page, so the actions never cover the differences. */
@media (max-height: 520px) {
  .resolver[open] { display: block; overflow-y: auto; }
  .resolver-body { overflow: visible; }
}
</style>
