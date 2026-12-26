<script setup lang="ts">
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { safeHexColor } from './blockAppearance'
import type { Port } from './types'

const props = defineProps<{ port: Port }>()
const handleStyle = computed(() => ({ backgroundColor: safeHexColor(props.port.color) || undefined }))
</script>

<template>
  <div class="node-port">
    <template v-if="port.direction !== 'out'">
      <Handle :id="port.id" type="target" :position="Position.Left" :style="handleStyle" />
      <em class="input-protocol">{{ port.protocol }}</em>
    </template>
    <span>{{ port.label }}</span>
    <template v-if="port.direction !== 'in'">
      <em class="output-protocol">{{ port.protocol }}</em>
      <Handle :id="port.id" type="source" :position="Position.Right" :style="handleStyle" />
    </template>
  </div>
</template>

<style scoped>
.node-port {
  display: grid;
  grid-template-columns: 1fr 1.4fr 1fr;
  align-items: center;
  gap: 4px;
  overflow-wrap: anywhere;
}
.input-protocol { grid-column: 1; text-align: left; }
.node-port span { grid-column: 2; text-align: center; }
.output-protocol { grid-column: 3; text-align: right; }
</style>
