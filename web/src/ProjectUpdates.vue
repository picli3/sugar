<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpCircleIcon } from '@heroicons/vue/24/outline'
import { messages } from './i18n'
import type { ProjectListItem } from './types'

const props = defineProps<{ updates: NonNullable<ProjectListItem['block_updates']>; language: 'es' | 'en' }>()
const copy = computed(() => messages[props.language])
</script>

<template>
  <div class="project-updates">
    <ArrowUpCircleIcon aria-hidden="true" />
    <div>
      <strong>{{ updates.count === 1 ? copy.oneBlockUpdate : copy.blockUpdates.replace('{count}', String(updates.count)) }}</strong>
      <span>{{ updates.names.join(' · ') }}{{ updates.more ? ' +' + updates.more : '' }}</span>
    </div>
  </div>
</template>

<style scoped>
.project-updates {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 10px 0;
  padding: 8px 10px;
  border-radius: 9px;
  background: #fff4d6;
  color: #794600;
  font-size: 13px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.app-shell:not(.light) .project-updates { background: #3a2e12; color: #ffd27a; }
.project-updates svg { width: 18px; flex: none; }
.project-updates span { display: block; margin-top: 2px; }
</style>
