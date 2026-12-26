<script setup lang="ts">
import { scaleImage } from './annotationSize'
import type { Annotation } from './types'
const props = defineProps<{ value: Annotation; disabled: boolean; t: (key: string) => string }>()
const emit = defineEmits<{ change: [patch: Partial<Annotation>]; remove: []; duplicate: [] }>()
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
  <h2>{{ t(value.kind === 'text' ? 'boardText' : 'boardImage') }}</h2>
  <fieldset class="annotation-fields" :disabled="disabled">
    <template v-if="value.kind === 'text'">
      <label class="full">{{ t('noteContent') }}
        <textarea id="annotation-content" rows="4" maxlength="2000" :value="value.text" @input="emit('change', { text: ($event.target as HTMLTextAreaElement).value })" />
      </label>
      <label>{{ t('noteSize') }}<input type="number" min="10" max="120" :value="value.fontSize" @change="numeric('fontSize', $event)"></label>
      <label>{{ t('noteWeight') }}
        <select :value="value.fontWeight" @change="emit('change', { fontWeight: +($event.target as HTMLSelectElement).value })">
          <option v-for="weight in [400,500,600,700]" :key="weight" :value="weight">{{ t('weight' + weight) }}</option>
        </select>
      </label>
      <label>{{ t('noteAlign') }}
        <select :value="value.align" @change="emit('change', { align: ($event.target as HTMLSelectElement).value as 'left' | 'center' | 'right' })">
          <option v-for="side in ['left','center','right']" :key="side" :value="side">{{ t('align' + side) }}</option>
        </select>
      </label>
      <label class="italic-option"><input type="checkbox" :checked="value.italic" @change="emit('change', { italic: !value.italic })">{{ t('noteItalic') }}</label>
      <label>{{ t('noteColor') }}<input type="color" :value="value.color || '#64748b'" @input="emit('change', { color: ($event.target as HTMLInputElement).value })"></label>
      <button class="secondary" :disabled="!value.color" @click="emit('change', { color: '' })">{{ t('automaticColor') }}</button>
    </template>
    <label>{{ t('noteWidth') }}<input type="number" min="32" max="4096" :value="value.width" @change="numeric('width', $event)"></label>
    <label>{{ t('noteHeight') }}<input type="number" min="32" max="4096" :value="value.height" @change="numeric('height', $event)"></label>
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
.annotation-fields .italic-option { display: flex; font-style: italic; align-items: center; min-height: 42px; }
.annotation-fields input[type=checkbox] { width: 18px; height: 18px; min-height: 0; }
</style>
