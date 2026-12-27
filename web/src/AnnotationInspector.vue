<script setup lang="ts">
import { computed, ref } from 'vue'
import { BoldIcon, ItalicIcon, ChevronDownIcon } from '@heroicons/vue/24/outline'
import { minimumSize, scaleImage, toggleSignature } from './annotationSize'
import type { TextSignature } from './textAuthors'
import type { Annotation } from './types'
import AuthorAvatar from './AuthorAvatar.vue'
import HelpLink from './HelpLink.vue'
const props = defineProps<{ value: Annotation; signature?: TextSignature; disabled: boolean; language: 'es' | 'en'; t: (key: string) => string }>()
const signed = computed(() => props.value.kind === 'text' && props.value.showAuthor === true && !!props.signature)
const minimum = computed(() => minimumSize(signed.value))
const emit = defineEmits<{ change: [patch: Partial<Annotation>]; remove: []; duplicate: [] }>()
const alignments = ['left', 'center', 'right'] as const
const regularWeight = ref(400)
function toggleBold() {
  const a = props.value
  if (a.kind !== 'text') return
  if (a.fontWeight !== 700) regularWeight.value = a.fontWeight
  emit('change', { fontWeight: a.fontWeight === 700 ? regularWeight.value : 700 })
}
function numeric(key: 'width' | 'height' | 'fontSize', event: Event) {
  const input = event.target as HTMLInputElement
  const value = Math.min(+input.max, Math.max(+input.min, Math.round(input.valueAsNumber)))
  const a = props.value
  if (!Number.isFinite(value)) {
    input.value = String(key === 'fontSize' ? (a.kind === 'text' ? a.fontSize : '') : a[key])
    return
  }
  if (key !== 'fontSize' && a.kind === 'image') {
    const { width, height } = scaleImage(a.width, a.height, value / a[key])
    input.value = String(key === 'width' ? width : height)
    emit('change', { width, height })
  } else {
    input.value = String(value)
    emit('change', { [key]: value })
  }
}
</script>

<template>
  <div class="help-heading">
    <h2>{{ t(value.kind === 'text' ? 'boardText' : 'boardImage') }}</h2><HelpLink topic="annotations" :language="language" />
  </div>
  <fieldset class="annotation-fields" :disabled="disabled">
    <template v-if="value.kind === 'text'">
      <label class="full">{{ t('noteContent') }}
        <textarea id="annotation-content" rows="4" maxlength="2000" :value="value.text" @input="emit('change', { text: ($event.target as HTMLTextAreaElement).value })" />
      </label>
      <div class="format-panel full">
        <div role="group" :aria-label="t('noteSize')">
          <button type="button" :disabled="value.fontSize <= 10" :aria-label="t('smallerText')" :title="t('smallerText')"
            @click="emit('change', { fontSize: value.fontSize - 1 })"><span class="size-symbol">A<sup>−</sup></span></button>
          <input type="number" min="10" max="120" :aria-label="t('noteSize')" :title="t('noteSize')" :value="value.fontSize" @change="numeric('fontSize', $event)">
          <button type="button" :disabled="value.fontSize >= 120" :aria-label="t('largerText')" :title="t('largerText')"
            @click="emit('change', { fontSize: value.fontSize + 1 })"><span class="size-symbol larger">A<sup>+</sup></span></button>
        </div>
        <div role="group" :aria-label="t('noteWeight')">
          <button type="button" :aria-label="t('weight700')" :title="t('weight700')" :aria-pressed="value.fontWeight === 700" @click="toggleBold">
            <BoldIcon />
          </button>
          <label class="picker" :title="t('noteWeight') + ' · ' + t('weight' + value.fontWeight)">
            <ChevronDownIcon />
            <select :aria-label="t('noteWeight')" :value="value.fontWeight" @change="emit('change', { fontWeight: +($event.target as HTMLSelectElement).value })">
              <option v-for="weight in [400,500,600,700]" :key="weight" :value="weight">{{ t('weight' + weight) }}</option>
            </select>
          </label>
          <button type="button" :aria-label="t('noteItalic')" :title="t('noteItalic')" :aria-pressed="value.italic"
            @click="emit('change', { italic: !value.italic })"><ItalicIcon /></button>
        </div>
        <div role="group" :aria-label="t('noteAlign')">
          <button v-for="(side, index) in alignments" :key="side" type="button" :aria-label="t('align' + side)"
            :title="t('align' + side)" :aria-pressed="value.align === side" @click="emit('change', { align: side })">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M3 4h18M3 14h18" />
              <path d="M3 9h10M3 19h10" :transform="'translate(' + index * 4 + ' 0)'" />
            </svg>
          </button>
        </div>
        <div role="group" :aria-label="t('noteColor')">
          <label class="picker" :title="t('noteColor')">
            <span class="color-symbol" :style="{ borderColor: value.color || 'currentColor' }" aria-hidden="true">A</span>
            <input type="color" :aria-label="t('noteColor')" :value="value.color || '#64748b'" @input="emit('change', { color: ($event.target as HTMLInputElement).value })">
          </label>
          <button type="button" class="auto-color" :title="t('automaticColor')" :aria-label="t('automaticColor')" :disabled="!value.color"
            @click="emit('change', { color: '' })">Auto</button>
        </div>
      </div>
      <div class="author-field full">
        <label><input type="checkbox" :checked="signed" :disabled="!signature" aria-describedby="annotation-author-hint"
          @change="emit('change', toggleSignature(value, ($event.target as HTMLInputElement).checked))">{{ t('showAuthor') }}</label>
        <p v-if="signature" class="author-name"><AuthorAvatar :name="signature.name" :image="signature.image" /><span>{{ signature.label }}</span></p>
        <p id="annotation-author-hint" class="hint">{{ t(signature ? 'showAuthorHint' : 'unsignedText') }}</p>
      </div>
    </template>
    <label>{{ t('noteWidth') }}<input type="number" :min="minimum.width" max="4096" :value="value.width" @change="numeric('width', $event)"></label>
    <label>{{ t('noteHeight') }}<input type="number" :min="minimum.height" max="4096" :value="value.height" @change="numeric('height', $event)"></label>
    <template v-if="!disabled">
      <p class="hint full">{{ t('resizeHint') }}</p>
      <button class="secondary" @click="emit('duplicate')">{{ t('copyNote') }}</button>
      <button class="danger" @click="emit('remove')">{{ t('delete') }}</button>
    </template>
  </fieldset>
</template>

<style scoped>
.annotation-fields { border: none; padding: 0; margin: 12px 0; min-width: 0; display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px 10px; align-items: end; }
.full { grid-column: 1/-1; }
.annotation-fields label { display: grid; gap: 6px; margin: 0; font-size: 13px; min-width: 0; }
.annotation-fields :is(input,select,textarea,button) { min-width: 0; width: 100%; min-height: 42px; margin: 0; }
.format-panel { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 4px 8px; padding: 4px; border: 1px solid var(--border); border-radius: 12px; }
.format-panel [role=group] { position: relative; display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); align-items: center; }
.format-panel [role=group]:nth-child(even)::before { content: ''; position: absolute; left: -4px; height: 22px; border-left: 1px solid var(--border); }
.format-panel button, .format-panel label.picker { display: grid; place-items: center; position: relative; background: transparent; color: var(--text); padding: 0; border: 0; border-radius: 7px; box-shadow: none; min-height: 44px; cursor: pointer; }
.format-panel svg { width: 21px; height: 21px; }
.format-panel .picker svg { width: 16px; }
.format-panel .picker :is(select,input) { position: absolute; inset: 0; height: 100%; opacity: 0; cursor: pointer; padding: 0; }
.format-panel .picker:focus-within { outline: 2px solid var(--accent); }
.format-panel button:hover:enabled, .format-panel .picker:hover { background: var(--bg); }
.format-panel button[aria-pressed=true] { color: var(--accent); background: color-mix(in srgb, var(--accent) 13%, transparent); }
.format-panel input[type=number] { appearance: textfield; text-align: center; font-size: 15px; padding: 0; min-height: 34px; }
.format-panel input::-webkit-inner-spin-button, .format-panel input::-webkit-outer-spin-button { appearance: none; }
.size-symbol, .color-symbol { font: 600 16px/1 Arial,sans-serif; }
.size-symbol.larger, .color-symbol { font-size: 19px; }
.size-symbol sup { font: bold 13px Arial,sans-serif; vertical-align: top; top: 0; }
.color-symbol { border-bottom: 4px solid; width: 21px; text-align: center; }
.format-panel .auto-color { grid-column: span 2; font-size: 13px; }
.annotation-fields .author-field label { display: flex; align-items: center; gap: 10px; min-height: 44px; font-size: 14px; cursor: pointer; }
.annotation-fields .author-field input { width: 20px; height: 20px; min-height: 0; flex: none; accent-color: var(--accent); }
.author-field p { margin: 0; }
.author-field .author-name { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 13px; }
.author-name span:last-child { min-width: 0; overflow-wrap: anywhere; }
</style>
