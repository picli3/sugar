<script setup lang="ts">
import { inject, ref } from 'vue'
import { scaleImage } from './annotationSize'
import type { Annotation, Block } from './types'

const props = defineProps<{ annotation: Annotation; block: Block; active?: boolean }>()
const emit = defineEmits<{ resize: [size: { width: number; height: number }] }>()
const imageUrl = inject('imageUrl', (url: string) => url)
const box = ref<HTMLElement>()
const preview = ref<{ width: number; height: number }>()
let start: { x: number; y: number; zoom: number } | undefined
function begin(event: PointerEvent) {
  if (!box.value || event.button !== 0 || !event.isPrimary) return
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  start = { x: event.clientX, y: event.clientY, zoom: box.value.getBoundingClientRect().width / props.annotation.width }
}
function move(event: PointerEvent) {
  if (!start || !event.isPrimary) return
  const clamp = (n: number) => Math.max(32, Math.min(4096, Math.round(n)))
  const { width, height, kind } = props.annotation
  const x = (event.clientX - start.x) / start.zoom
  const y = (event.clientY - start.y) / start.zoom
  if (kind === 'image') {
    preview.value = scaleImage(width, height, 1 + (x * width + y * height) / (width ** 2 + height ** 2))
  } else preview.value = { width: clamp(width + x), height: clamp(height + y) }
}
function finish(commit: boolean) {
  if (commit && preview.value) emit('resize', preview.value)
  preview.value = start = undefined
}
</script>

<template>
  <div ref="box" class="board-annotation" :class="{ active }"
    :style="{ width: (preview || annotation).width + 'px', height: (preview || annotation).height + 'px' }">
    <img v-if="annotation.kind === 'image'" :src="imageUrl(block.image || '')" :alt="block.name" draggable="false">
    <div v-else class="note-text" :style="{ fontSize: annotation.fontSize + 'px', fontWeight: annotation.fontWeight,
      color: annotation.color || 'var(--text)', fontStyle: annotation.italic ? 'italic' : 'normal', textAlign: annotation.align }">{{ annotation.text }}</div>
    <span v-if="active" class="resize-grip nodrag nopan" aria-hidden="true"
      @pointerdown.stop.prevent="begin" @pointermove="move" @pointerup.stop="finish(true)" @lostpointercapture="finish(false)" />
  </div>
</template>

<style scoped>
.board-annotation { position: relative; user-select: none; }
.board-annotation.active { outline: 2px dashed var(--accent); outline-offset: 2px; }
.note-text, img { width: 100%; height: 100%; pointer-events: none; }
.note-text { white-space: pre-wrap; overflow-wrap: anywhere; overflow: hidden; line-height: 1.25; }
img { display: block; object-fit: contain; }
.resize-grip { position: absolute; bottom: -17px; right: -17px; width: 34px; height: 34px; cursor: nwse-resize; touch-action: none; display: grid; place-items: center; }
.resize-grip::after { content: ''; width: 14px; height: 14px; background: var(--accent); border: 2px solid white; border-radius: 4px; }
</style>
