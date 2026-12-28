<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { CubeIcon, PlusIcon, FolderIcon, PaperClipIcon, CodeBracketIcon, ClockIcon, MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import { messages } from './i18n'
import HelpLinks from './HelpLinks.vue'

const props = defineProps<{
  language: 'es' | 'en'
  editable: boolean
  selected?: string
  creating: boolean
  wide: boolean
}>()
defineEmits<{ create: [] }>()
const text = computed(() => messages[props.language])
const page = ref<HTMLElement>()
const catalog = ref<HTMLElement>()
const hasBlock = computed(() => !!props.selected || props.creating)
const sections = computed(() => [
  { key: 'overview', label: text.value.blockDetails, icon: CubeIcon },
  { key: 'files', label: text.value.blockFiles, icon: PaperClipIcon },
  { key: 'yaml', label: 'YAML', icon: CodeBracketIcon },
  ...(props.selected ? [{ key: 'history', label: text.value.blockVersions, icon: ClockIcon }] : []),
])
const active = ref('overview')
const managing = ref(false)
const browsing = ref(false)
function show(section: string) {
  managing.value = false
  browsing.value = false
  active.value = section
  page.value?.closest('main')?.scrollTo({ top: 0 })
}
// On narrow screens choosing a block hides the catalog, so the focus moves to the button that reopens it.
async function keepFocus() {
  const inside = catalog.value?.contains(document.activeElement)
  await nextTick()
  if (inside && !catalog.value?.offsetHeight) page.value?.querySelector<HTMLElement>('.library-browse button')?.focus()
}
function closeCatalog() {
  void keepFocus()
  browsing.value = false
}
watch([() => props.selected, () => props.creating], () => {
  void keepFocus()
  show('overview')
})
watch(() => props.editable, () => { managing.value = false })
</script>

<template>
  <div ref="page" class="library-page">
    <header>
      <div>
        <div class="eyebrow">{{ text.reusable }}</div>
        <h1 class="font-display mt-1.5 text-3xl font-bold tracking-tight">{{ text.library }}</h1>
        <HelpLinks :topics="editable ? ['catalog', 'blocks'] : ['catalog']" :language="language" />
      </div>
      <div class="sugar-ui flex flex-wrap gap-2">
        <UButton v-if="editable" color="neutral" :variant="managing ? 'soft' : 'outline'"
          :aria-pressed="managing" @click="managing = !managing; browsing = false">
          <FolderIcon class="size-5" aria-hidden="true" />{{ managing ? text.blocks : text.manageCategories }}
        </UButton>
        <UButton v-if="editable" @click="show('overview'); $emit('create')">
          <PlusIcon class="size-5" aria-hidden="true" />{{ text.newBlock }}
        </UButton>
      </div>
    </header>
    <div v-if="editable" v-show="managing" class="library-panels">
      <slot name="categories" />
    </div>
    <div v-show="!managing" class="library-workspace" :class="{ focused: wide && active === 'yaml' && hasBlock, browsing, 'has-block': hasBlock }">
      <div v-if="hasBlock" class="library-browse sugar-ui">
        <UButton block color="neutral" variant="outline" :aria-expanded="browsing" aria-controls="library-catalog" @click="browsing = !browsing">
          <MagnifyingGlassIcon class="size-5" aria-hidden="true" />{{ browsing ? text.blockDetails : text.searchBlocks }}
        </UButton>
      </div>
      <aside id="library-catalog" ref="catalog" class="library-list" :aria-label="text.blocks">
        <h2>{{ text.blocks }}</h2>
        <slot name="catalog" :close="closeCatalog" />
      </aside>
      <div v-if="hasBlock" class="library-panels">
        <div class="content-card library-head">
          <slot name="title" />
          <nav class="sugar-ui" :aria-label="text.blockDetails">
            <UButton v-for="section in sections" :key="section.key" block
              :variant="active === section.key ? 'soft' : 'ghost'" :color="active === section.key ? 'primary' : 'neutral'"
              :aria-pressed="active === section.key" @click="show(section.key)">
              <component :is="section.icon" class="size-5 shrink-0" aria-hidden="true" />
              {{ section.label }}
            </UButton>
          </nav>
        </div>
        <div v-for="section in sections" v-show="active === section.key" :key="section.key"
          class="library-group" role="region" :aria-label="section.label">
          <slot :name="section.key" :preview="() => show('yaml')" />
        </div>
        <slot name="save" />
      </div>
      <section v-else class="content-card library-empty">
        <CubeIcon class="size-10 text-primary" aria-hidden="true" />
        <h2>{{ text.select }}</h2>
        <p class="hint">{{ text.browseBlocks }}</p>
      </section>
    </div>
  </div>
</template>

<style>
.library-page { width: min(100%, 1280px); margin-inline: auto; padding: clamp(16px, 3.5vw, 44px); container: library / inline-size; }
.library-page > header, .library-page .detail-title { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.library-page > header { justify-content: space-between; margin-bottom: 24px; }
.library-page :is(button, input, select, a) { min-height: 44px; max-width: 100%; }
.library-page button { white-space: normal; justify-content: center; }
.library-page .library-list button { justify-content: start; }
.library-workspace { display: grid; grid-template-columns: 284px minmax(0,1fr); align-items: start; gap: 24px; }
.library-page .library-list { position: sticky; top: 18px; max-height: calc(100dvh - 120px); overflow: auto; padding: 14px; min-width: 0; }
.library-list h2 { font-size: 12px; font-weight: 700; color: var(--muted); letter-spacing: .08em; text-transform: uppercase; }
.library-list .catalog-block.chosen { color: var(--accent); background: var(--accent-deep); }
.library-list .catalog-block span:last-child { min-width: 0; }
.library-list .catalog-search button { top: 0; }
.library-list .catalog-search input { font-size: 16px; }
.library-list .catalog-toggle strong, .library-list .catalog-block strong { font-size: 14px; }
.library-list .pagination-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-block: 10px; }
.library-list .pagination-controls .wide { width: auto; margin-left: auto; font-size: 12px; }
.library-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-bottom: 16px; }
.library-fields label:last-child { grid-column: 1 / -1; }
.library-panels .icon-picker summary { min-height: 44px; }
.library-panels .icon-picker-menu { max-width: min(320px, 100cqi - 40px); }
.library-browse, .library-workspace.focused .library-list { display: none; }
.library-workspace.focused { grid-template-columns: minmax(0,1fr); }
.library-panels { container: library-panels / inline-size; }
.library-panels, .library-group { display: grid; gap: 16px; grid-template-columns: minmax(0,1fr); min-width: 0; }
.library-page .content-card { margin: 0; padding: clamp(16px, 3cqi, 26px); min-width: 0; overflow-wrap: anywhere; font-size: 14px; }
.library-page .hint { font-size: 14px; line-height: 1.55; }
.library-page .library-empty { display: grid; justify-items: center; text-align: center; padding-block: 64px; }
.library-page .library-empty h2 { margin: 14px 0 6px; }
.library-page .detail-title h2 { margin: 0; flex: 1 1 160px; }
.library-head nav { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; margin-top: 16px; border-top: 1px solid var(--border); padding-top: 12px; }
.library-panels label { display: block; min-width: 0; font-size: 14px; color: var(--text); margin: 0; }
.library-panels :is(input, select, textarea) { min-width: 0; font-size: 16px; }
.library-panels label > :is(input, select, textarea) { display: block; width: 100%; margin-top: 6px; }
.library-panels :is(input, select, textarea):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.library-panels .block-extra-fields, .library-pair { display: grid; gap: 16px; min-width: 0; }
.library-panels .block-extra-fields { margin-top: 16px; }
.library-panels .block-color-inputs, .library-panels .yaml-editor-heading, .library-panels .version-row { flex-wrap: wrap; }
.library-panels .block-color-inputs input[type=text] { flex-basis: 110px; }
.library-panels .block-editor { margin-top: 12px; min-height: 48dvh; font: 14px/1.55 ui-monospace, monospace; }
.library-panels .compare-box { margin-top: 0; }
.library-panels .version-row span { flex: 1 1 160px; }
.library-panels .version-row, .library-panels .link-button, .library-panels .datasheet-link { font-size: 14px; }
.library-panels .inline-form { margin: 0; }
.library-panels .category-admin-content { gap: 16px; margin: 0; }
.library-panels .category-admin-row { padding-top: 16px; }
.library-panels .category-admin-row small { overflow-wrap: anywhere; }
@container library (max-width: 850px) {
  .library-workspace { grid-template-columns: minmax(0,1fr); gap: 12px; }
  .library-page .library-list { position: static; max-height: none; }
  .library-browse { display: block; }
  .library-panels .yaml-editor-heading button { display: none; }
  .library-workspace.has-block:not(.browsing) .library-list, .library-workspace.browsing .library-panels, .library-workspace .library-empty { display: none; }
  .library-workspace.browsing .library-list { display: block; }
}
@container library-panels (min-width: 650px) {
  .library-pair { grid-template-columns: repeat(2, minmax(0,1fr)); }
  .library-panels :is(.property-link-add, .property-link-row) { grid-template-columns: 1fr 1.5fr auto; align-items: center; }
}
@container library-panels (max-width: 560px) {
  .library-head nav { grid-template-columns: repeat(2, minmax(0,1fr)); }
  .library-fields, .library-panels .block-classification { grid-template-columns: minmax(0,1fr); }
  .library-panels .inline-form > *, .library-panels .detail-title button, .library-panels .detail-title label { width: 100%; }
  .library-panels .category-create > :is(input, select), .library-panels .category-admin-row .icon-picker { flex-basis: 100%; }
  .library-panels .block-editor { font-size: 16px; }
  .library-panels .icon-picker-menu { position: static; width: 100%; margin-top: 6px; }
  .library-panels .icon-picker-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
</style>
