<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue'
import UButton from '@nuxt/ui/components/Button.vue'
import UInput from '@nuxt/ui/components/Input.vue'
import { AdjustmentsHorizontalIcon, ChevronDownIcon, Squares2X2Icon, ListBulletIcon, MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import SelectField from './SelectField.vue'
import TextField from './TextField.vue'
import { messages } from './i18n'
import { emptyCollectionFilters, hasCollectionFilters, type CollectionFilters } from './collectionView'

const props = defineProps<{ language: 'es' | 'en'; mode: 'grid' | 'list'; filters: CollectionFilters; busy: boolean; searchLabel: string }>()
const emit = defineEmits<{ mode: [value: 'grid' | 'list']; apply: [value: CollectionFilters] }>()
const text = computed(() => messages[props.language])
const draft = reactive({ ...props.filters })
const open = ref(false)
const panelId = useId()
// The name has its own visible field, so it does not count as an advanced filter.
const advancedActive = computed(() => hasCollectionFilters({ ...props.filters, name: '' }))
const views = computed(() => [
  { mode: 'grid', label: text.value.gridView, icon: Squares2X2Icon },
  { mode: 'list', label: text.value.listView, icon: ListBulletIcon },
] as const)
const sorts = computed(() => [
  { value: 'default', label: text.value.defaultOrder },
  { value: 'name', label: text.value.name },
  { value: 'created', label: text.value.createdAt },
  { value: 'modified', label: text.value.modifiedAt },
  { value: 'size', label: text.value.size },
])
const directions = computed(() => [
  { value: 'asc', label: text.value.ascending },
  { value: 'desc', label: text.value.descending },
])
watch(() => props.filters, value => Object.assign(draft, value))
// Buttons use aria-disabled while loading: disabling the focused button would drop keyboard focus.
function apply() { if (!props.busy) emit('apply', { ...draft }) }
function clear() {
  if (props.busy) return
  Object.assign(draft, emptyCollectionFilters())
  apply()
}
</script>

<template>
  <div class="collection-controls sugar-ui">
    <form class="collection-search" role="search" @submit.prevent="apply">
      <UInput v-model="draft.name" type="search" maxlength="200" enterkeyhint="search" class="min-w-0 flex-1"
        :ui="{ base: 'min-h-11 text-base' }" :placeholder="searchLabel" :aria-label="searchLabel" />
      <UButton type="submit" color="neutral" variant="outline" class="size-11 shrink-0 justify-center"
        :aria-label="searchLabel" :title="searchLabel" :aria-disabled="busy">
        <MagnifyingGlassIcon class="size-5" aria-hidden="true" />
      </UButton>
    </form>
    <UButton color="neutral" :variant="open || advancedActive ? 'soft' : 'ghost'" class="min-h-11"
      :aria-expanded="open" :aria-controls="panelId" @click="open = !open">
      <AdjustmentsHorizontalIcon class="size-5 shrink-0" aria-hidden="true" />
      {{ advancedActive ? text.advancedFiltersActive : text.advancedFilters }}
      <ChevronDownIcon class="size-4 shrink-0" :class="{ 'rotate-180': open }" aria-hidden="true" />
    </UButton>
    <div class="collection-views" role="group" :aria-label="text.collectionView">
      <UButton v-for="view in views" :key="view.mode" class="size-11 justify-center"
        :variant="mode === view.mode ? 'soft' : 'ghost'" :color="mode === view.mode ? 'primary' : 'neutral'"
        :title="view.label" :aria-label="view.label" :aria-pressed="mode === view.mode" @click="emit('mode', view.mode)">
        <component :is="view.icon" class="size-5" aria-hidden="true" />
      </UButton>
    </div>
    <form v-show="open" :id="panelId" class="collection-filters" :aria-label="text.advancedFilters" @submit.prevent="apply">
      <div class="collection-fields">
        <SelectField v-model="draft.sort" :label="text.sortBy" :items="sorts" />
        <SelectField v-model="draft.direction" :label="text.sortDirection" :items="directions" />
      </div>
      <!-- Always visible with the panel: an invalid range inside a closed group would block the form silently. -->
      <fieldset>
        <legend>{{ text.dateAndSizeFilters }}</legend>
        <div class="collection-fields">
          <TextField v-model="draft.createdFrom" :label="text.createdFrom" type="date" :max="draft.createdTo || undefined" />
          <TextField v-model="draft.createdTo" :label="text.createdTo" type="date" :min="draft.createdFrom || undefined" />
          <TextField v-model="draft.modifiedFrom" :label="text.modifiedFrom" type="date" :max="draft.modifiedTo || undefined" />
          <TextField v-model="draft.modifiedTo" :label="text.modifiedTo" type="date" :min="draft.modifiedFrom || undefined" />
          <TextField v-model="draft.minBytes" :label="text.minBytes" type="number" inputmode="numeric" min="0"
            :max="draft.maxBytes || 2147483647" step="1" />
          <TextField v-model="draft.maxBytes" :label="text.maxBytes" type="number" inputmode="numeric"
            :min="draft.minBytes || 0" max="2147483647" step="1" />
        </div>
        <p class="hint">{{ text.collectionDateHint }}</p>
      </fieldset>
      <div class="flex flex-wrap gap-2">
        <UButton type="submit" class="min-h-11" :aria-disabled="busy">{{ text.applyFilters }}</UButton>
        <UButton color="neutral" variant="outline" class="min-h-11" :aria-disabled="busy" @click="clear">{{ text.clearFilters }}</UButton>
      </div>
    </form>
  </div>
</template>

<style scoped>
.collection-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 24px; }
.collection-search { display: flex; flex: 1 1 260px; max-width: 480px; min-width: 0; gap: 6px; }
.collection-views { display: flex; gap: 4px; margin-left: auto; }
.collection-filters {
  display: grid; gap: 16px; flex: 1 0 100%; min-width: 0; padding: 16px;
  background: var(--surface); border: 1px solid var(--border-default); border-radius: 12px;
}
.collection-filters fieldset { min-width: 0; }
.collection-filters legend { margin-bottom: 12px; font-size: 14px; font-weight: 600; }
.collection-filters .hint { margin-top: 10px; font-size: 13px; }
.collection-fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); gap: 12px; }
@media (max-width: 600px) { .collection-controls { margin-bottom: 16px; } }
</style>
