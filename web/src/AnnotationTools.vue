<script setup lang="ts">
import { ref } from 'vue'
import { ArrowUpTrayIcon, PhotoIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { collectionPath, emptyCollectionFilters } from './collectionView'
import { usePagedList } from './pagination'
import type { GalleryImage } from './types'

const props = defineProps<{
  t: (key: string) => string
  disabled: boolean
  request: (path: string) => Promise<{ items: GalleryImage[]; nextCursor: string | null }>
  upload: (file: File, scope: 'personal') => Promise<GalleryImage>
}>()
const emit = defineEmits<{ text: []; image: [item: GalleryImage, width: number, height: number] }>()
const { items, cursor, loading, first, more, reset } = usePagedList<GalleryImage>(props.request, collectionPath('images', emptyCollectionFilters()), item => item.id)
const uploadInput = ref<HTMLInputElement>()
const dialog = ref<HTMLDialogElement>()
const error = ref(''), pending = ref(false)
let generation = 0
async function browse(next = false) {
  error.value = ''
  if (!next) dialog.value?.showModal()
  try { await (next ? more() : first()) } catch (e) { error.value = String(e) }
}
async function choose(source: GalleryImage | File) {
  if (props.disabled || pending.value) return
  const current = generation
  pending.value = true
  error.value = ''
  try {
    const item = source instanceof File ? await props.upload(source, 'personal') : source
    const image = new Image()
    image.src = item.url
    await image.decode()
    if (current !== generation || !dialog.value?.open || props.disabled) return
    dialog.value.close()
    emit('image', item, image.naturalWidth, image.naturalHeight)
  } catch (e) {
    if (current === generation) error.value = e instanceof Error ? e.message : String(e)
  } finally {
    if (current === generation) pending.value = false
  }
}
function pick(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void choose(file)
}
function clear() {
  generation++
  pending.value = false
  reset()
}
</script>

<template>
  <div class="annotation-tools">
    <button class="secondary" :disabled="disabled" :aria-label="t('addText')" :title="t('addText')" @click="emit('text')"><b aria-hidden="true">T</b><span>{{ t('boardText') }}</span></button>
    <button class="secondary" :disabled="disabled" :aria-label="t('addImage')" :title="t('addImage')" @click="browse()"><PhotoIcon class="ui-icon" /><span>{{ t('boardImage') }}</span></button>
  </div>
  <dialog ref="dialog" aria-labelledby="board-images-title" @close="clear">
    <div class="section-heading"><h2 id="board-images-title">{{ t('addImage') }}</h2><button class="secondary" :aria-label="t('close')" @click="dialog?.close()"><XMarkIcon class="ui-icon" /></button></div>
    <input ref="uploadInput" type="file" hidden accept="image/png,image/jpeg,image/webp" @change="pick">
    <button class="secondary upload-action" :disabled="pending" @click="uploadInput?.click()"><ArrowUpTrayIcon class="ui-icon" />{{ t('uploadImage') }}</button>
    <p class="hint">{{ t('imageLimit') }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <h3>{{ t('gallery') }}</h3>
    <div class="pictures">
      <button v-for="item in items" :key="item.id" class="secondary" :disabled="pending" @click="choose(item)">
        <img :src="item.url" loading="lazy" alt=""><span>{{ item.name }}</span>
      </button>
    </div>
    <button v-if="cursor" class="secondary" :disabled="loading || pending" @click="browse(true)">{{ t('loadMoreImages') }}</button>
  </dialog>
</template>

<style scoped>
.annotation-tools { position: absolute; top: 12px; left: 12px; z-index: 4; display: flex; gap: 5px; }
.annotation-tools button { min-width: 44px; min-height: 44px; background: var(--surface); }
.annotation-tools b { font: bold 20px Georgia,serif; }
dialog { margin: auto; padding: 20px; width: min(92vw,580px); max-height: 85dvh; border-radius: 18px; color: var(--text); background: var(--surface); border: 1px solid var(--border); }
dialog::backdrop { background: #10182788; }
dialog [hidden] { display: none; }
dialog .upload-action { margin: 14px 0 6px; min-height: 44px; }
dialog h3 { margin: 18px 0 10px; }
.pictures { display: grid; grid-template-columns: repeat(auto-fill,minmax(120px,1fr)); gap: 10px; margin-bottom: 12px; }
.pictures button { display: grid; min-width: 0; grid-template-columns: minmax(0,1fr); }
.pictures img { height: 88px; width: 100%; object-fit: contain; }
.pictures span { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
@media (max-width: 1100px) { .annotation-tools span { display: none; } }
</style>
