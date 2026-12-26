<script lang="ts">
// Match the renderer's two slots without starting a request for every card on the page.
const waiting = new Set<() => Promise<void>>()
let active = 0
function runNext() {
  const task = waiting.values().next().value
  if (!task || active >= 2) return
  waiting.delete(task)
  active++
  task().finally(() => { active--; runNext() })
}
</script>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { FolderIcon } from '@heroicons/vue/24/outline'

const props = defineProps<{ id: string; revision: number; visibility: string }>()
const frame = ref<HTMLElement>()
const image = ref('')
const controller = new AbortController()
let observer: IntersectionObserver | undefined

async function load() {
  observer?.disconnect()
  const { signal } = controller
  const id = encodeURIComponent(props.id)
  const url = props.visibility === 'public'
    ? `/api/project-preview/${id}/${props.revision}.png`
    : `/api/projects/${id}/preview/${props.revision}.png`
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(url, { signal })
      if (response.status === 429 && attempt < 2 && response.headers.get('retry-after') === '1') {
        await new Promise(resolve => setTimeout(resolve, 1000))
        continue
      }
      if (!response.ok || response.headers.get('content-type') !== 'image/png') return
      const blob = await response.blob()
      if (!signal.aborted) image.value = URL.createObjectURL(blob)
      return
    }
  } catch { /* The folder remains usable on network errors or navigation. */ }
}
function clearImage() {
  if (image.value) URL.revokeObjectURL(image.value)
  image.value = ''
}
onMounted(() => {
  observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return waiting.delete(load)
    waiting.add(load)
    runNext()
  }, { rootMargin: '180px' })
  observer.observe(frame.value!)
})
onUnmounted(() => {
  observer?.disconnect()
  waiting.delete(load)
  controller.abort()
  clearImage()
})
</script>

<template>
  <div ref="frame" class="project-thumbnail" aria-hidden="true">
    <img v-if="image" :src="image" alt="" draggable="false" decoding="async" @error="clearImage">
    <FolderIcon v-else class="ui-icon" />
  </div>
</template>

<style scoped>
/* Keep the full drawing, omitting the 104px social heading already shown on the card. */
.project-thumbnail {
  position: relative;
  aspect-ratio: 1200 / 526;
  margin: 0 -20px 5px;
  overflow: hidden;
  border-radius: 11px 11px 0 0;
  border-bottom: 1px solid var(--border);
  background: var(--surface2);
  display: grid;
  place-items: center;
}
.project-thumbnail img { position: absolute; bottom: 0; width: 100%; height: auto; }
.project-thumbnail .ui-icon { width: 34px; height: 34px; color: var(--muted); }
</style>
