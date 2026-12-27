<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Port } from './types'
import { messages } from './i18n'

const props = defineProps<{ port: Port; sources: Port[]; language: 'es' | 'en'; editable: boolean }>()
const emit = defineEmits<{ change: [port: Port] }>()
const text = computed(() => messages[props.language])
const reference = ref<string | null>(''), output = ref(''), low = ref(''), high = ref('')
const current = computed(() => [props.port.voltage, props.port.voltageRange?.min, props.port.voltageRange?.max, props.port.voltageFrom].map(v => String(v ?? '')))
const automatic = computed(() => props.port.direction === 'bidirectional')
const hasOptions = computed(() => automatic.value || props.sources.length > 0)
function reset() {
  output.value = current.value[0]
  low.value = current.value[1]
  high.value = current.value[2]
  reference.value = current.value[3] || (output.value || !hasOptions.value ? '' : null)
}
watch([() => current.value.join('|'), () => !!hasOptions.value], reset, { immediate: true })
const changed = computed(() => [reference.value === null ? '' : output.value, low.value, high.value, reference.value ?? ''].some((v, i) => v !== current.value[i]))
function decimal(value: string) {
  return /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value) ? Number(value.replace(',', '.')) : NaN
}
const invalid = computed(() => {
  const v = decimal(output.value), min = decimal(low.value), max = decimal(high.value)
  if (reference.value === '' && output.value && (!Number.isFinite(v) || v <= 0)) return text.value.invalidPower
  if ((low.value || high.value) && (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max <= 0 || min > max)) return text.value.invalidRange
  return ''
})
function apply() {
  if (!props.editable || invalid.value || !changed.value) return
  const next = { ...props.port }
  if (reference.value) next.voltageFrom = reference.value
  else delete next.voltageFrom
  if (reference.value === '' && output.value) next.voltage = decimal(output.value)
  else delete next.voltage
  if (low.value) next.voltageRange = { min: decimal(low.value), max: decimal(high.value) }
  else delete next.voltageRange
  reset()
  emit('change', next)
}
</script>

<template>
  <div class="power-fields" @keydown.enter.prevent.stop="apply">
    <label v-if="port.direction !== 'in' && hasOptions">{{ text.powerOrigin }}
      <select v-model="reference" :disabled="!editable">
        <option :value="null">{{ automatic ? text.powerFromWire : text.unspecifiedVoltage }}</option>
        <option value="">{{ text.fixedPower }}</option>
        <option v-for="p in sources" :key="p.id" :value="p.id">↳ {{ p.label }} ({{ p.id }})</option>
      </select>
    </label>
    <label v-if="port.direction !== 'in' && reference === ''">{{ text.powerOutput }}
      <input v-model.trim="output" inputmode="decimal" placeholder="3.3" :disabled="!editable">
    </label>
    <template v-if="port.direction !== 'out'">
      <strong>{{ text.powerInput }}</strong>
      <div class="range">
        <label>{{ text.powerMin }}<input v-model.trim="low" inputmode="decimal" placeholder="0.8" :disabled="!editable"></label>
        <label>{{ text.powerMax }}<input v-model.trim="high" inputmode="decimal" placeholder="3.6" :disabled="!editable"></label>
      </div>
    </template>
    <template v-if="editable">
      <span v-if="invalid" role="alert">{{ invalid }}</span>
      <span v-else class="hint">{{ text.powerHint }}</span>
      <button type="button" class="secondary" :disabled="!!invalid || !changed" @click="apply">{{ text.applyPower }}</button>
    </template>
  </div>
</template>

<style scoped>
.power-fields, .power-fields label { display: grid; gap: 6px; min-width: 0; font-weight: 600; }
.power-fields { padding: 12px; border: 1px solid var(--border); border-radius: 12px; gap: 10px; }
.range { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
.power-fields select, .power-fields input, .power-fields button { min-width: 0; width: 100%; margin: 0; min-height: 44px; }
.power-fields input { font-size: 16px; }
.power-fields span { font-size: 12px; font-weight: 400; }
[role=alert] { color: var(--danger, #b53b25); }
</style>
