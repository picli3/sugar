<script setup lang="ts">
import { computed } from 'vue'
import { formatProperty, visibleProperties } from './propertyDisplay'

const props = defineProps<{ properties?: Record<string, unknown>; keys?: string[] }>()
const rows = computed(() => visibleProperties(props.properties, props.keys))
</script>

<template>
  <dl v-if="rows.length" class="node-properties">
    <div v-for="[key, value] in rows" :key="key">
      <dt>{{ key }}</dt>
      <dd>{{ formatProperty(value) }}</dd>
    </div>
  </dl>
</template>

<style scoped>
.node-properties {
  display: grid;
  gap: 5px;
  margin: 0;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface2) 55%, var(--surface));
  font-size: 12px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.node-properties > div { display: flex; justify-content: space-between; gap: 10px; }
dt { color: var(--muted); }
dd { margin: 0; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
</style>
