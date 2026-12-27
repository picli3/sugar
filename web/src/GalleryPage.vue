<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import {
  ArrowUpTrayIcon, CheckIcon, CircleStackIcon, ClipboardDocumentIcon, PhotoIcon,
  TrashIcon, XMarkIcon, ArrowsPointingOutIcon,
} from '@heroicons/vue/24/outline'
import CollectionControls from './CollectionControls.vue'
import CollectionSortHeader from './CollectionSortHeader.vue'
import ImageStoragePanel from './ImageStoragePanel.vue'
import { messages } from './i18n'
import HelpLinks from './HelpLinks.vue'
import { canRemoveImage } from './imageAccess'
import { emptyCollectionFilters, formatBytes, hasCollectionFilters, type CollectionFilters, type CollectionSortField } from './collectionView'
import type { GalleryImage, User } from './types'

const props = defineProps<{
  user: User
  images: GalleryImage[]
  busy: boolean
  loading: boolean
  hasMore: boolean
  storageVersion: number
  mode: 'grid' | 'list'
  filters: CollectionFilters
}>()
const emit = defineEmits<{
  mode: [mode: 'grid' | 'list']
  apply: [filters: CollectionFilters]
  sort: [field: CollectionSortField]
  more: []
  upload: [file: File, scope: GalleryImage['scope']]
  remove: [id: string]
}>()
const text = computed(() => messages[props.user.language])
const admin = computed(() => props.user.role === 'Admin')
const editable = computed(() => admin.value || props.user.role === 'dev')
const pending = computed(() => props.loading || props.busy)
const grid = computed(() => props.mode === 'grid')
const filtered = computed(() => hasCollectionFilters(props.filters))
const scope = ref<GalleryImage['scope']>('personal')
const picker = ref<HTMLInputElement>()
const storage = ref(false)
const dialog = ref<HTMLDialogElement>()
const selected = ref<GalleryImage>()
const address = ref<HTMLInputElement>()
const copied = ref('')
const manual = ref(false)
const columns = computed(() => [
  { field: 'name', label: text.value.name },
  { field: 'created', label: text.value.createdAt },
  { field: 'modified', label: text.value.modifiedAt },
  { field: 'size', label: text.value.size },
] as const)
function upload() {
  const file = picker.value?.files?.[0]
  if (picker.value) picker.value.value = ''
  if (file) emit('upload', file, scope.value)
}
async function preview(image: GalleryImage) {
  selected.value = image
  manual.value = false
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
}
async function copy(image: GalleryImage) {
  manual.value = false
  try {
    await navigator.clipboard.writeText(image.url)
    copied.value = image.id
    setTimeout(() => { if (copied.value === image.id) copied.value = '' }, 2500)
  } catch {
    await preview(image)
    manual.value = true
    await nextTick()
    address.value?.focus()
    address.value?.select()
  }
}
</script>

<template>
  <div class="gallery-page">
    <header>
      <div>
        <div class="eyebrow">{{ text.imageCollection }}</div>
        <h1 class="font-display mt-1.5 text-3xl font-bold tracking-tight">{{ text.gallery }}</h1>
        <HelpLinks :topics="['gallery', 'quotas']" :language="user.language" />
      </div>
      <div class="gallery-toolbar">
        <label v-if="admin">{{ text.libraryScope }}
          <select v-model="scope" :disabled="pending">
            <option value="personal">{{ text.libraryPersonal }}</option>
            <option value="catalog">{{ text.libraryCatalog }}</option>
          </select>
        </label>
        <div class="sugar-ui flex flex-wrap gap-2">
          <UButton color="neutral" :variant="storage ? 'soft' : 'outline'" :aria-expanded="storage"
            aria-controls="gallery-storage" @click="storage = !storage">
            <CircleStackIcon class="size-5" aria-hidden="true" />{{ text.galleryStorage }}
          </UButton>
          <UButton v-if="editable" :disabled="pending" @click="picker?.click()">
            <ArrowUpTrayIcon class="size-5" aria-hidden="true" />{{ text.uploadImage }}
          </UButton>
        </div>
        <input v-if="editable" ref="picker" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="upload" />
      </div>
    </header>
    <div v-show="storage" id="gallery-storage">
      <section class="content-card">
        <h2>{{ text.galleryInfo }}</h2>
        <p class="hint">{{ text.galleryHint }}</p>
        <p v-if="editable" class="hint">{{ text.imageLimit }}</p>
      </section>
      <ImageStoragePanel :language="user.language" :refresh-key="storageVersion" />
    </div>
    <section class="content-card gallery-tools" :aria-label="text.collectionView">
      <CollectionControls :language="user.language" :mode="mode" :filters="filters" :busy="pending"
        :search-label="text.gallerySearch" @mode="emit('mode', $event)" @apply="emit('apply', $event)" />
    </section>
    <p class="gallery-count" role="status">
      {{ loading ? text.collectionLoading : text.galleryLoaded.replace('{count}', String(images.length)) }}
    </p>
    <section v-if="!images.length && !loading" class="content-card gallery-empty">
      <PhotoIcon class="size-10 text-primary" aria-hidden="true" />
      <h2>{{ filtered ? text.collectionEmpty : text.galleryEmpty }}</h2>
      <button v-if="filtered" class="secondary mt-4" :disabled="pending" @click="emit('apply', emptyCollectionFilters())">
        {{ text.clearFilters }}
      </button>
    </section>
    <component v-if="images.length" :is="grid ? 'div' : 'table'" :class="grid ? 'gallery-tiles' : 'gallery-table'">
      <template v-if="!grid">
        <caption class="sr-only">{{ text.gallery }}</caption>
        <thead><tr>
          <th scope="col">{{ text.collectionPreview }}</th>
          <CollectionSortHeader v-for="column in columns" :key="column.field" :field="column.field"
            :label="column.label" :filters="filters" :busy="pending" @sort="emit('sort', $event)" />
          <th scope="col">{{ text.actions }}</th>
        </tr></thead>
      </template>
      <component :is="grid ? 'div' : 'tbody'" class="gallery-results">
        <component v-for="image in images" :key="image.id" :is="grid ? 'article' : 'tr'" class="gallery-entry">
          <component :is="grid ? 'div' : 'td'" class="gallery-thumb">
            <button :aria-label="text.previewImage + ' · ' + image.name" @click="preview(image)">
              <img :src="image.url" :alt="image.name" loading="lazy" />
              <ArrowsPointingOutIcon v-if="grid" class="size-5" aria-hidden="true" />
            </button>
          </component>
          <component :is="grid ? 'div' : 'td'" class="gallery-name">
            <strong :title="image.name">{{ image.name }}</strong>
            <small>{{ image.scope === 'catalog' ? text.libraryCatalog : text.libraryPersonal }}</small>
            <small v-if="grid">{{ image.creator || text.sugarUser }} · {{ formatBytes(image.size_bytes, user.language) }}</small>
          </component>
          <template v-if="!grid">
            <td v-for="(date, key) in { createdAt: image.created_at, modifiedAt: image.updated_at }" :key="key">
              <span>{{ text[key] }}</span>
              <time :datetime="date">{{ new Date(date).toLocaleString(user.language) }}</time>
            </td>
            <td><span>{{ text.size }}</span>{{ formatBytes(image.size_bytes, user.language) }}</td>
          </template>
          <component :is="grid ? 'div' : 'td'" class="gallery-buttons">
            <div class="sugar-ui">
              <UButton variant="soft" color="primary" :title="text.copyUrl" :aria-label="text.copyUrl + ' · ' + image.name"
                @click="copy(image)">
                <component :is="copied === image.id ? CheckIcon : ClipboardDocumentIcon" class="size-5" aria-hidden="true" />
                <span>{{ text.copyUrl }}</span>
              </UButton>
              <UButton v-if="canRemoveImage(user, image)" variant="ghost" color="neutral" :aria-label="text.moveToTrash + ' · ' + image.name"
                :title="text.moveToTrash" :disabled="pending" @click="emit('remove', image.id)">
                <TrashIcon class="size-5" aria-hidden="true" />
              </UButton>
            </div>
          </component>
        </component>
      </component>
    </component>
    <p class="sr-only" role="status">{{ copied ? text.imageCopied : '' }}</p>
    <div v-if="hasMore" class="sugar-ui mt-5 flex justify-center">
      <UButton variant="outline" :disabled="pending" @click="emit('more')">{{ text.loadMoreImages }}</UButton>
    </div>
    <dialog ref="dialog" class="gallery-dialog" aria-labelledby="image-name" @close="selected = undefined">
      <template v-if="selected">
        <header>
          <h2 id="image-name">{{ selected.name }}</h2>
          <button class="secondary" :aria-label="text.close" @click="dialog?.close()"><XMarkIcon class="size-5" /></button>
        </header>
        <img :src="selected.url" :alt="selected.name" />
        <p class="hint">{{ selected.creator || text.sugarUser }} · {{ new Date(selected.created_at).toLocaleString(user.language) }}
          · {{ formatBytes(selected.size_bytes, user.language) }}</p>
        <div class="gallery-address">
          <input ref="address" :aria-label="text.galleryAddress" :value="selected.url" readonly @focus="address?.select()" />
          <button class="secondary" @click="copy(selected)">{{ text.copyUrl }}</button>
        </div>
        <p role="status">{{ manual ? text.copyImageHint : copied === selected.id ? text.imageCopied : '' }}</p>
      </template>
    </dialog>
  </div>
</template>

<style>
.gallery-page {
  width: min(100%, 1280px);
  margin-inline: auto;
  padding: clamp(16px, 3.5vw, 44px);
  container: gallery / inline-size;
}
.gallery-page header, .gallery-toolbar, .gallery-address {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.gallery-page > header { margin-bottom: 24px; flex-wrap: wrap; align-items: end; }
.gallery-toolbar { flex-wrap: wrap; align-items: end; }
.gallery-toolbar label { display: grid; gap: 6px; font-size: 14px; margin: 0; }
.gallery-page :is(button, input, select, summary) { min-height: 44px; max-width: 100%; }
.gallery-page button { white-space: normal; justify-content: center; }
.gallery-page :is(input, select) { min-width: 0; font-size: 16px; }
.gallery-page :is(button, input, select, summary):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.gallery-page .content-card { margin: 0; padding: clamp(16px, 2cqi, 24px); font-size: 14px; }
.gallery-page .hint { font-size: 14px; line-height: 1.55; overflow-wrap: anywhere; }
#gallery-storage { margin-bottom: 16px; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(360px, 100%), 1fr)); gap: 16px; }
#gallery-storage .content-card { display: grid; align-content: start; gap: 8px; overflow-wrap: anywhere; }
#gallery-storage .content-card h2 { margin: 0; }
#gallery-storage button { justify-self: start; }
.gallery-tools .collection-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px 16px;
  margin: 0;
}
.gallery-tools .collection-search { display: flex; gap: 6px; }
.gallery-tools .collection-search input { flex: 1; }
.gallery-tools .collection-search button { display: grid; place-items: center; padding: 0; width: 46px; }
.gallery-tools .collection-advanced { grid-column: 1 / -1; margin: 0; }
.gallery-tools summary { align-content: center; font-weight: 600; }
.gallery-tools .collection-advanced > summary { color: var(--accent); font-size: 14px; }
.gallery-tools .collection-filter-form { margin: 0 0 16px; }
.gallery-tools .collection-filter-form label { min-width: min(100%, 180px); font-size: 14px; }
.gallery-tools .collection-ranges { min-width: 0; }
.gallery-tools .collection-range-fields { grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr)); }
.gallery-count { color: var(--muted); font-size: 14px; margin-block: 20px 12px; }
.gallery-page .gallery-empty { text-align: center; display: grid; justify-items: center; padding-block: 56px; }
.gallery-page .gallery-empty h2 { margin: 12px 0 0; }
.gallery-tiles .gallery-results { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
.gallery-tiles .gallery-entry, .gallery-table {
  background: var(--surface);
  border-radius: 14px;
  border: 1px solid var(--border);
  overflow: hidden;
}
.gallery-tiles .gallery-entry { display: flex; flex-direction: column; min-width: 0; container: tile / inline-size; }
.gallery-thumb button {
  display: grid;
  place-items: center;
  width: 100%;
  position: relative;
  background: var(--surface2);
  cursor: zoom-in;
}
.gallery-thumb img { width: 100%; height: 100%; object-fit: contain; }
.gallery-thumb button:hover { box-shadow: inset 0 0 0 2px var(--accent); }
.gallery-thumb button:focus-visible { outline-offset: -3px; }
.gallery-thumb svg { position: absolute; right: 8px; top: 8px; background: var(--surface); border-radius: 6px; padding: 4px; width: 26px; height: 26px; }
.gallery-tiles .gallery-thumb button { aspect-ratio: 4 / 3; padding: 12px; }
.gallery-tiles .gallery-thumb img { position: absolute; padding: 12px; }
.gallery-tiles .gallery-name { padding: 14px 14px 12px; flex: 1; }
.gallery-name { min-width: 0; overflow-wrap: anywhere; }
.gallery-name strong { font-size: 15px; }
.gallery-name small { display: block; font-size: 13px; color: var(--muted); margin-top: 4px; }
.gallery-tiles .gallery-name strong { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.gallery-tiles .gallery-buttons { padding: 0 12px 12px; }
.gallery-buttons > div { display: flex; gap: 6px; align-items: center; }
.gallery-buttons button { min-width: 44px; }
.gallery-buttons button:first-child { flex: 1; }
.gallery-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 14px; text-align: left; }
.gallery-table :is(th, td) { padding: 10px 12px; vertical-align: middle; }
.gallery-table td { border-top: 1px solid var(--border); }
.gallery-table th { background: var(--surface2); font-size: 13px; color: var(--muted); }
.gallery-table .gallery-thumb button { width: 68px; height: 58px; border-radius: 8px; overflow: hidden; }
.gallery-table .gallery-thumb img { position: absolute; padding: 4px; }
.gallery-table td > span { display: none; }
.gallery-table .gallery-name { width: 28%; }
.gallery-table .gallery-buttons { width: 194px; }
.gallery-dialog {
  margin: auto;
  width: min(800px, 94vw);
  max-height: 92dvh;
  padding: clamp(16px, 3vw, 28px);
  border: 1px solid var(--border);
  border-radius: 16px;
  color: var(--text);
  background: var(--surface);
  overflow: auto;
  overscroll-behavior: contain;
}
.gallery-dialog::backdrop { background: #000a; }
.gallery-dialog h2 { font: 600 20px 'Inter'; overflow-wrap: anywhere; }
.gallery-dialog > img { width: 100%; max-height: 56dvh; object-fit: contain; margin: 16px 0; background: var(--surface2); border-radius: 10px; }
.gallery-address { margin-top: 12px; }
.gallery-address input { flex: 1; }
.gallery-dialog [role=status] { color: var(--accent); font-size: 14px; }
@container gallery (max-width: 900px) {
  .gallery-table { display: block; background: none; border: none; overflow: visible; }
  .gallery-table thead { display: none; }
  .gallery-table tbody { display: grid; gap: 12px; }
  .gallery-table .gallery-entry {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 8px 12px;
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: 14px;
    padding: 14px;
  }
  .gallery-table .gallery-entry td { padding: 0; width: auto; border: none; }
  .gallery-table td:not(.gallery-thumb, .gallery-name) { grid-column: 1 / -1; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px; }
  .gallery-table td > span { display: inline; color: var(--muted); }
  .gallery-table .gallery-buttons > div { width: 100%; }
}
@container gallery (max-width: 620px) {
  .gallery-page > header { margin-bottom: 16px; }
  .gallery-toolbar, .gallery-toolbar > *, .gallery-toolbar select { width: 100%; }
  .gallery-toolbar button, .gallery-tools .collection-view-buttons button { flex: 1 1 auto; }
  .gallery-tools .collection-controls { grid-template-columns: minmax(0,1fr); }
  .gallery-tools .header-actions button { flex: 1 1 auto; }
  .gallery-tiles .gallery-results { grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
  .gallery-tools .collection-range-fields { grid-template-columns: minmax(0, 1fr); }
  .gallery-address { flex-direction: column; align-items: stretch; }
}
@container gallery (max-width: 280px) {
  .gallery-tiles .gallery-results { grid-template-columns: minmax(0,1fr); }
}
@container tile (max-width: 205px) {
  .gallery-tiles .gallery-buttons { padding: 0 8px 8px; }
  .gallery-tiles .gallery-name { padding: 10px; }
  .gallery-buttons button span { display: none; }
  .gallery-buttons button { padding-inline: 4px; }
}
</style>
