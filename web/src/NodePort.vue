<script setup lang="ts">
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { supportsLogic } from './portCompatibility'
import { safeHexColor } from './blockAppearance'
import type { Port } from './types'

const props = defineProps<{ port: Port }>()
const voltage = computed(() => supportsLogic(props.port) ? (props.port.logicVoltage ? props.port.logicVoltage + ' V' : '? V') : '')
const handleStyle = computed(() => ({ backgroundColor: safeHexColor(props.port.color) || undefined }))
</script>

<template>
  <div class="node-port" :class="{ digital: voltage }">
    <template v-if="port.direction !== 'out'">
      <Handle :id="port.id" type="target" :position="Position.Left" :style="handleStyle" />
      <em class="input-protocol">{{ port.protocol }}<small v-if="voltage" :class="{ missing: !port.logicVoltage }">{{ voltage }}</small></em>
    </template>
    <span>{{ port.label }}</span>
    <template v-if="port.direction !== 'in'">
      <em class="output-protocol">{{ port.protocol }}<small v-if="voltage" :class="{ missing: !port.logicVoltage }">{{ voltage }}</small></em>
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
.node-port.digital { padding-block: 2px; }
.digital em { line-height: 13px; }
.digital small { display: block; font-size: 11px; font-weight: 600; color: var(--text); white-space: nowrap; }
.digital small.missing { color: var(--muted); }
.input-protocol { grid-column: 1; text-align: left; }
.node-port span { grid-column: 2; text-align: center; }
.output-protocol { grid-column: 3; text-align: right; }
</style>
