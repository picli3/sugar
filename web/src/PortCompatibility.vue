<script setup lang="ts">
import { computed, ref } from 'vue'
import { PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { usesOutputRail, type PortReading } from './voltageGraph.js'
import type { Port } from './types'
import { messages } from './i18n'
import ElectricalFields from './ElectricalFields.vue'
import { voltageText } from './voltageDiagnostics'
import PowerFields from './PowerFields.vue'
import HelpLink from './HelpLink.vue'
import { portVoltage, logicLevels, supportsLogic, withProtocols, withVoltage } from './portCompatibility'
import { safeHexColor } from './blockAppearance'

const props = defineProps<{ port: Port; ports: Port[]; reading?: PortReading; language: 'es' | 'en'; editable: boolean; suggestions: string[] }>()
const emit = defineEmits<{ change: [port: Port] }>()
const text = computed(() => messages[props.language])
const sources = computed(() => props.ports.filter(p => p.protocol.trim() === 'POWER' && p.id && p.id !== props.port.id))
const level = computed(() => props.port.logicVoltageFrom ? 'ref:' + props.port.logicVoltageFrom : String(props.port.logicVoltage ?? ''))
const powerSummary = computed(() => {
  const { port, reading } = props
  const input = port.direction === 'out' ? '' : portVoltage(port, 'in', reading)
  const output = port.direction === 'in' ? '' : portVoltage(port, 'out', reading)
  return [...new Set([input, output].filter(Boolean))].join(' · ')
})
const logicSummary = computed(() => {
  const { port, reading } = props
  if (!port.logicVoltageFrom) return port.logicVoltage ? port.logicVoltage + ' V' : text.value.unspecifiedVoltage
  return '↳ ' + port.logicVoltageFrom + (reading?.logic.value ? ' · ' + reading.logic.value + ' V' : '')
})
const status = computed(() => {
  if (props.reading?.fault) return voltageText[props.language].electricalFault
  if (props.reading?.unverified) return voltageText[props.language].unverified
  if (props.reading?.incomplete) return text.value.incompleteSignal
  if (props.reading?.mismatch) return text.value.signalMismatch
  const state = props.port.protocol.trim() === 'POWER' ? props.reading?.power : props.reading?.logic
  if (state?.status === 'conflict') return text.value.sourceConflict
  if (state?.status === 'cycle') return text.value.sourceCycle
  if (state?.status === 'range') return text.value.sourceRange
  if (state?.status === 'unknown' && (props.port.voltageFrom || props.port.logicVoltageFrom)) return text.value.voltagePending
  return ''
})
const expanded = ref(false)
const custom = ref('')
const names = computed(() => (props.port.compatibleWith || []).map(name => name.trim()))
const available = computed(() => [...new Set([...props.suggestions, 'POWER', 'ANALOG', 'GPIO', 'PWM', 'ENABLE', 'UART', 'I2C', 'SPI'])]
  .filter(name => name !== props.port.protocol.trim() && !names.value.includes(name)))
function add(name: string) {
  const value = name.trim()
  if (!value || value === props.port.protocol.trim() || names.value.includes(value)) return
  emit('change', withProtocols(props.port, [...names.value, value]))
  custom.value = ''
}
function setVoltage(event: Event) {
  const input = event.target as HTMLSelectElement
  const value = input.value
  // Restore the current selection if the parent rejects an incompatible edit.
  input.value = level.value
  if (value.startsWith('ref:')) emit('change', { ...withVoltage(props.port), logicVoltageFrom: value.slice(4) })
  else emit('change', withVoltage(props.port, value ? Number(value) : undefined))
}
</script>

<template>
  <details class="port-compat" :data-port="port.id" @toggle="expanded = ($event.target as HTMLDetailsElement).open">
    <summary>
      <span v-if="safeHexColor(port.color)" class="port-color-swatch" :style="{ backgroundColor: port.color }"></span>
      <strong>{{ port.label }}</strong>
      <code>{{ port.protocol }} · {{ port.direction }}{{ port.color ? ' · ' + port.color : '' }}</code>
      <span v-if="port.protocol.trim() === 'POWER'" class="extra">{{ powerSummary }}</span>
      <span v-if="supportsLogic(port) && !usesOutputRail(port)" class="extra">{{ logicSummary }}</span>
      <span v-if="port.voltageFrom" class="extra">↳ {{ port.voltageFrom }}</span>
      <span v-if="status" class="extra">⚠ {{ status }}</span>
      <span v-if="names.length" class="extra">+{{ names.length }}</span>
    </summary>
    <div class="options">
      <HelpLink v-if="port.protocol.trim() === 'POWER'" topic="power" :language="language" variant="text" />
      <HelpLink v-if="supportsLogic(port)" topic="logic" :language="language" variant="text" />
      <PowerFields :sources="sources" v-if="port.protocol.trim() === 'POWER'" :port="port" :language="language" :editable="editable" @change="emit('change', $event)" />
      <label v-if="supportsLogic(port) && !usesOutputRail(port)" class="logic-level">
        {{ text.logicVoltage }}
        <select :disabled="!editable" :value="level" @change="setVoltage">
          <option value="">{{ text.unspecifiedVoltage }}</option>
          <optgroup v-if="sources.length" :label="text.inheritPower">
            <option v-for="p in sources" :key="p.id" :value="'ref:' + p.id">↳ {{ p.label }} ({{ p.id }})</option>
          </optgroup>
          <option v-for="v in logicLevels" :key="v" :value="v">{{ v }} V</option>
        </select>
      </label>
      <span v-if="supportsLogic(port) && usesOutputRail(port)" class="hint">
        {{ language === 'es' ? 'El nivel lógico sigue al voltaje de salida.' : 'Logic level follows the output voltage.' }}
      </span>
      <slot v-if="expanded" />
      <ElectricalFields v-if="expanded && supportsLogic(port)" :port="port" :language="language" :editable="editable" :sources="sources" @change="emit('change', $event)" />
      <div class="help-heading compat-heading">
        <strong>{{ text.compatibleProtocols }}</strong><HelpLink topic="converters" :language="language" />
      </div>
      <div class="chips">
        <span v-if="!names.length" class="hint">{{ text.primaryOnly }}</span>
        <template v-for="name in names" :key="name">
          <button v-if="editable" type="button" class="secondary chosen" :aria-label="text.removeProtocol + ' ' + name"
            @click="emit('change', withProtocols(port, names.filter(n => n !== name)))">{{ name }} <XMarkIcon class="ui-icon" /></button>
          <span v-else>{{ name }}</span>
        </template>
      </div>
      <template v-if="editable">
        <div class="chips">
          <button v-for="name in available" :key="name" type="button" class="secondary"
            :aria-label="text.addProtocol + ' ' + name" @click="add(name)"><PlusIcon class="ui-icon" />{{ name }}</button>
        </div>
        <div class="custom">
          <input v-model="custom" :placeholder="text.customProtocol" :aria-label="text.customProtocol"
            maxlength="400" @keydown.enter.prevent="add(custom)">
          <button type="button" class="secondary" :aria-label="text.addProtocol" :title="text.addProtocol"
            :disabled="!custom.trim() || custom.trim() === port.protocol.trim() || names.includes(custom.trim())"
            @click="add(custom)"><PlusIcon class="ui-icon" /></button>
        </div>
      </template>
    </div>
  </details>
</template>

<style scoped>
.port-compat { border-bottom: 1px solid var(--border); font-size: 13px; min-width: 0; overflow-wrap: anywhere; }
summary { cursor: pointer; padding: 13px 0; line-height: 1.6; }
summary code { color: var(--muted); margin-left: 6px; font-size: 12px; white-space: normal; }
.extra { color: var(--accent); font-weight: 700; margin-left: 6px; }
.logic-level { display: grid; gap: 6px; font-weight: 600; }
.logic-level select { min-width: 0; width: 100%; min-height: 44px; margin: 0; }
.options { display: grid; gap: 10px; padding-bottom: 14px; grid-template-columns: minmax(0, 1fr); }
.options .compat-heading { margin: 0; }
.chips, .custom { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.chips button, .custom button { min-height: 36px; max-width: 100%; padding: 6px 10px; font-size: 12px; white-space: normal; }
.chips .chosen { border-color: var(--accent); color: var(--accent); }
.custom input { flex: 1; min-width: 0; }
@media (pointer: coarse) {
  .chips button, .custom button, .custom input { min-height: 44px; }
  .custom input { font-size: 16px; }
}
</style>
