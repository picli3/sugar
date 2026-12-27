<script setup lang="ts">
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { voltageText, symbol, severity } from './voltageDiagnostics'
import { portVoltage } from './portCompatibility'
import { safeHexColor } from './blockAppearance'
import type { PortReading } from './voltageGraph.js'
import type { Port } from './types'

const props = defineProps<{ port: Port; language: 'es' | 'en'; reading?: PortReading }>()
const input = computed(() => portVoltage(props.port, 'in', props.reading))
const output = computed(() => portVoltage(props.port, 'out', props.reading))
const power = computed(() => props.port.protocol.trim() === 'POWER')
const state = computed(() => power.value ? props.reading?.power : props.reading?.logic)
const status = computed(() => props.reading?.fault ? 'electricalFault' : props.reading?.unverified ? 'unverified' : props.reading?.mismatch ? 'mismatch' : props.reading?.incomplete ? 'incomplete' : state.value?.status || 'unknown')
const inherited = computed(() => power.value ? !!props.port.voltageFrom || (props.port.voltage === undefined && state.value?.value !== undefined) : !!props.port.logicVoltageFrom)
const description = computed(() => {
  if (!input.value && !output.value) return ''
  const text = voltageText[props.language]
  const value = state.value?.value
  const origin = inherited.value ? text.inherited : value !== undefined ? text.fixed : ''
  const ref = props.port.logicVoltageFrom || props.port.voltageFrom
  return [props.port.label, origin, ref, value !== undefined ? value + ' V' : '', status.value !== 'resolved' ? text[status.value] : ''].filter(Boolean).join(' · ')
})
const marker = computed(() => inherited.value && state.value?.status === 'resolved' ? '↳ ' : '')
const handleStyle = computed(() => ({ backgroundColor: safeHexColor(props.port.color) || undefined }))
</script>

<template>
  <div class="node-port" :class="{ digital: input || output }" :title="description" :aria-label="description || undefined" :data-voltage="input || output ? severity(status) : undefined">
    <template v-if="port.direction !== 'out'">
      <Handle :id="port.id" type="target" :position="Position.Left" :style="handleStyle" />
      <em class="input-protocol">{{ port.protocol }}<small v-if="input" :class="{ missing: input === '? V' }">{{ marker }}{{ input }}</small></em>
    </template>
    <span>{{ port.label }}{{ reading?.fault || reading?.unverified || reading?.mismatch || reading?.incomplete ? ' ' + symbol(status) : '' }}</span>
    <template v-if="port.direction !== 'in'">
      <em class="output-protocol">{{ port.protocol }}<small v-if="output" :class="{ missing: output === '? V' }">{{ marker }}{{ output }}</small></em>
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
.digital small { display: block; font-size: 11px; font-weight: 600; color: var(--text); white-space: normal; }
.digital small.missing { color: var(--muted); }
.node-port[data-voltage="fault"] small { color: var(--danger); }
.node-port[data-voltage="pending"] small { color: var(--accent); }
.input-protocol { grid-column: 1; text-align: left; }
.node-port span { grid-column: 2; text-align: center; }
.output-protocol { grid-column: 3; text-align: right; }
</style>
