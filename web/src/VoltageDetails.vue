<script setup lang="ts">
import { ref } from 'vue'
import type { DiagramNode } from './types'
import type { VoltageGraph } from './voltageGraph.js'
import { supportsLogic } from './portCompatibility'
import VoltageTrace from './VoltageTrace.vue'

defineProps<{ node: DiagramNode; graph: VoltageGraph; language: 'es' | 'en' }>()
const open = ref(new Set<string>())
function toggle(id: string, event: Event) {
  if ((event.target as HTMLDetailsElement).open) open.value.add(id)
  else open.value.delete(id)
}
</script>

<template>
  <details v-for="port in node.block.ports.filter(p => p.protocol.trim() === 'POWER' || supportsLogic(p))"
    :key="port.id" @toggle="toggle(port.id, $event)">
    <summary>{{ port.label }} · {{ port.protocol }}</summary>
    <VoltageTrace v-if="open.has(port.id)" :graph="graph" :node="node.id" :id="port.id"
      :logic="port.protocol.trim() !== 'POWER'" :language="language" />
  </details>
</template>

<style scoped>
summary { padding: 12px 0; cursor: pointer; font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
details { border-top: 1px solid var(--border); }
</style>
