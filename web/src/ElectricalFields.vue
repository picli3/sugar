<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { electricalError, type Electrical } from './electrical.js'
import type { Port } from './types'
import HelpLinks from './HelpLinks.vue'

const props = defineProps<{ port: Port; sources: Port[]; language: 'es' | 'en'; editable: boolean }>()
const emit = defineEmits<{ change: [port: Port] }>()
const es = computed(() => props.language === 'es')
const draft = ref<Record<string, string>>({})
function reset() {
  draft.value = Object.fromEntries(Object.entries(props.port.electrical || {}).map(([key,v]) => [key,String(v)]))
}
watch(() => props.port.electrical, reset, { immediate: true })
const schmitt = computed(() => !!(draft.value.vtPlusMax || draft.value.vtMinusMin))
const fields = computed(() => {
  const groups: [string, string[]][] = []
  if (props.port.direction !== 'out') {
    groups.push([es.value ? 'Entrada' : 'Input', ['vihMin','vilMax','vtPlusMax','vtMinusMin','inputMin','inputMax']])
    groups.push([es.value ? 'Límites absolutos' : 'Absolute limits', ['absoluteMin','absoluteMax']])
  }
  if (props.port.direction !== 'in') groups.push([es.value ? 'Salida' : 'Output',draft.value.drive === 'openDrain' ? ['volMax','outputMin'] : ['vohMin','volMax','outputMin','outputMax']])
  return groups
})
const labels: Record<string,string> = {
  vihMin: 'VIH min', vilMax: 'VIL max', vtPlusMax: 'VT+ max', vtMinusMin: 'VT− min',
  inputMin: 'VIN min', inputMax: 'VIN max', absoluteMin: 'VIN abs min', absoluteMax: 'VIN abs max',
  vohMin: 'VOH min', volMax: 'VOL max', outputMin: 'VOUT min', outputMax: 'VOUT max',
}
const next = computed(() => {
  const entries = Object.entries(draft.value).filter(([,v]) => !!v?.trim()).map(([k,v]) => {
    if (['conditions','drive','pullUpFrom'].includes(k)) return [k,v]
    return [k,/^-?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(v.trim()) ? Number(v.replace(',','.')) : NaN]
  })
  const port = { ...props.port }
  if (entries.length) port.electrical = Object.fromEntries(entries) as Electrical
  else delete port.electrical
  return port
})
const invalid = computed(() => next.value.electrical && electricalError(next.value, props.sources))
const changed = computed(() => JSON.stringify(next.value.electrical) !== JSON.stringify(props.port.electrical))
function driveChanged() {
  if (draft.value.drive === 'openDrain') {
    delete draft.value.vohMin
    delete draft.value.outputMax
  }
  if (draft.value.drive === 'pushPull') {
    delete draft.value.pullUp
    delete draft.value.pullUpFrom
  }
}
</script>

<template>
  <details class="electrical">
    <summary>{{ es ? 'Configuración eléctrica avanzada' : 'Advanced electrical settings' }}
      <small>{{ port.electrical ? (es ? 'Configurada' : 'Configured') : (es ? 'Opcional' : 'Optional') }}</small></summary>
    <HelpLinks :topics="['electrical', 'margins']" :language="language" />
    <fieldset :disabled="!editable">
      <p>{{ es ? 'Para niveles iguales basta con el voltaje nominal. Añade límites en voltios solo si los necesitas.' : 'Matching nominal levels are enough. Add limits in volts only if needed.' }}</p>
      <label v-if="port.direction !== 'in'">{{ es ? 'Tipo de salida' : 'Output drive' }}
        <select v-model="draft.drive" @change="driveChanged">
          <option value="">—</option><option value="pushPull">Push-pull</option>
          <option value="openDrain">{{ es ? 'Drenador abierto' : 'Open drain' }}</option>
        </select>
      </label>
      <template v-for="[title,keys] in fields" :key="title">
        <strong>{{ title }}</strong>
        <p v-if="keys.includes('vihMin')">{{ es ? 'Usa VIH y VIL o, para Schmitt, VT+ y VT−.' : 'Use VIH and VIL or, for Schmitt, VT+ and VT−.' }}</p>
        <div class="pair">
          <label v-for="key in keys" :key="key">{{ labels[key] }}
            <input v-model="draft[key]" inputmode="decimal" placeholder="—" :aria-label="labels[key]"
              :disabled="schmitt && (key === 'vihMin' || key === 'vilMax')">
          </label>
        </div>
      </template>
      <template v-if="draft.drive !== 'pushPull'">
        <strong>Pull-up</strong>
        <label v-if="sources.length">{{ es ? 'Referencia' : 'Reference' }}
          <select v-model="draft.pullUpFrom" @change="draft.pullUp = ''">
            <option value="">{{ es ? 'Valor manual' : 'Manual value' }}</option>
            <option v-for="source in sources" :key="source.id" :value="source.id">{{ source.label }} ({{ source.id }})</option>
          </select>
        </label>
        <label v-if="!draft.pullUpFrom">Pull-up (V)<input v-model="draft.pullUp" inputmode="decimal" placeholder="—"></label>
      </template>
      <strong>{{ es ? 'Condiciones de la ficha' : 'Datasheet conditions' }}</strong>
      <label>{{ es ? 'Nivel lógico de referencia (V)' : 'Reference logic voltage (V)' }}<input v-model="draft.atVoltage" inputmode="decimal" placeholder="—"></label>
      <label>{{ es ? 'Carga, temperatura y fuente' : 'Load, temperature and source' }}<textarea v-model="draft.conditions" maxlength="500" rows="2" /></label>
      <p>{{ es ? 'Solo se comprueba el nivel de referencia. Las notas son informativas. El pull-up se considera ideal.' : 'Only the reference voltage is checked. Notes are informational. Pull-ups are treated as ideal.' }}</p>
      <p v-if="invalid" role="alert">{{ es ? 'Revisa' : 'Check' }} {{ invalid }}</p>
      <template v-if="editable">
        <button type="button" class="secondary" :disabled="!!invalid || !changed" @click="emit('change', next)">{{ es ? 'Aplicar límites' : 'Apply limits' }}</button>
        <button v-if="port.electrical || changed" type="button" class="link-button" @click="draft = {}">{{ es ? 'Vaciar campos' : 'Clear fields' }}</button>
      </template>
    </fieldset>
  </details>
</template>

<style scoped>
.electrical { border: 1px solid var(--border); border-radius: 10px; padding: 0 10px; }
summary { cursor: pointer; font-weight: 600; padding: 12px 0; }
summary small { display: block; margin-top: 2px; color: var(--muted); font-weight: 400; }
fieldset, label, .pair { display: grid; gap: 6px; min-width: 0; }
fieldset { border: none; margin: 0; padding: 0 0 10px; gap: 10px; }
.pair { grid-template-columns: repeat(2,minmax(0,1fr)); }
.electrical :is(input,select,textarea,button) { width: 100%; margin: 0; min-width: 0; min-height: 44px; }
label,p { font-size: 12px; line-height: 1.4; }
p { color: var(--muted); margin: 0; }
[role=alert] { color: var(--danger); }
@media (pointer:coarse) { input,select,textarea { font-size: 16px; } }
</style>
