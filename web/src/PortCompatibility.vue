<script setup lang="ts">
import { computed, ref } from 'vue'
import { PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import type { Port } from './types'
import { messages } from './i18n'
import PowerFields from './PowerFields.vue'
import { portVoltage, logicLevels, supportsLogic, withProtocols, withVoltage } from './portCompatibility'
import { safeHexColor } from './blockAppearance'

const props = defineProps<{ port: Port; language: 'es' | 'en'; editable: boolean; suggestions: string[] }>()
const emit = defineEmits<{ change: [port: Port] }>()
const text = computed(() => messages[props.language])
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
  const voltage = input.value ? Number(input.value) : undefined
  // Restore the current selection if the parent rejects an incompatible edit.
  input.value = String(props.port.logicVoltage ?? '')
  emit('change', withVoltage(props.port, voltage))
}
</script>

<template>
  <details class="port-compat">
    <summary>
      <span v-if="safeHexColor(port.color)" class="port-color-swatch" :style="{ backgroundColor: port.color }"></span>
      <strong>{{ port.label }}</strong>
      <code>{{ port.protocol }} · {{ port.direction }}{{ port.color ? ' · ' + port.color : '' }}</code>
      <span v-if="port.protocol.trim() === 'POWER'" class="extra">{{ [portVoltage(port, 'in'), portVoltage(port, 'out')].filter(Boolean).join(' · ') }}</span>
      <span v-if="supportsLogic(port)" class="extra">{{ port.logicVoltage ? port.logicVoltage + ' V' : text.unspecifiedVoltage }}</span>
      <span v-if="names.length" class="extra">+{{ names.length }}</span>
    </summary>
    <div class="options">
      <PowerFields v-if="port.protocol.trim() === 'POWER'" :port="port" :language="language" :editable="editable" @change="emit('change', $event)" />
      <label v-if="supportsLogic(port)" class="logic-level">
        {{ text.logicVoltage }}
        <select :disabled="!editable" :value="port.logicVoltage ?? ''" @change="setVoltage">
          <option value="">{{ text.unspecifiedVoltage }}</option>
          <option v-for="level in logicLevels" :key="level" :value="level">{{ level }} V</option>
        </select>
      </label>
      <strong>{{ text.compatibleProtocols }}</strong>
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
.chips, .custom { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.chips button, .custom button { min-height: 36px; max-width: 100%; padding: 6px 10px; font-size: 12px; white-space: normal; }
.chips .chosen { border-color: var(--accent); color: var(--accent); }
.custom input { flex: 1; min-width: 0; }
@media (pointer: coarse) {
  .chips button, .custom button, .custom input { min-height: 44px; }
  .custom input { font-size: 16px; }
}
</style>
