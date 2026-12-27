<script setup lang="ts">
import { computed } from 'vue'
import { severity, symbol, voltageText, volts, type VoltageTarget } from './voltageDiagnostics'
import type { VoltageGraph } from './voltageGraph.js'
import HelpLink from './HelpLink.vue'

const props = defineProps<{ graph: VoltageGraph; node: string; id: string; logic: boolean; language: 'es' | 'en'; navigate?: boolean }>()
const emit = defineEmits<{ locate: [port: VoltageTarget] }>()
const t = computed(() => voltageText[props.language])
const steps = computed(() => props.graph.trace(props.node, props.id, props.logic))
</script>

<template>
  <section v-if="steps.length" class="voltage-trace">
    <div class="step-title"><strong>{{ t.trace }}</strong><HelpLink :topic="logic ? 'gpio' : 'power'" :language="language" /></div>
    <ol>
      <li v-for="(step,i) in steps" :key="i" :class="severity(step.reading.status)">
        <small v-if="step.feeds !== undefined && step.feeds !== i - 1">{{ t.feeds }} #{{ step.feeds + 1 }}</small>
        <div class="step-title"><b>{{ i+1 }}</b>{{ step.name }} · {{ step.label }}</div>
        <div class="step-value">
          <span>{{ step.fixed !== undefined ? step.fixed + ' V' : volts(step.reading) }}</span>
          <span v-if="step.repeated">↻ {{ t.repeat }}</span>
          <span v-else-if="step.reading.status === 'resolved'">{{ step.fixed !== undefined ? t.fixed : '↳ ' + t.inherited }}</span>
          <span v-else>{{ symbol(step.reading.status) }} {{ t[step.reading.status] }}</span>
        </div>
        <small v-if="step.range">{{ step.range.min }}–{{ step.range.max }} V</small>
        <button v-if="i && navigate && !step.repeated" type="button" class="link-button" :aria-label="t.go + ' ' + step.name + ' ' + step.label" @click="emit('locate', step)">{{ t.go }} ↗</button>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.voltage-trace { font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
ol { list-style: none; margin: 8px 0; padding: 0; max-height: min(380px,45vh); overflow: auto; }
li { border-left: 2px solid var(--border); padding: 5px 9px; background: var(--bg); }
li + li { margin-top: 3px; }
.step-title, .step-value { display: flex; align-items: baseline; gap: 6px; }
.voltage-trace > .step-title { align-items: center; }
.step-title b { color: var(--muted); font-size: 11px; }
.step-value { font-weight: 600; flex-wrap: wrap; color: var(--text); }
.step-value span:last-child { font-size: 11px; color: var(--muted); }
.fault { border-color: var(--danger); }
.fault .step-value span:last-child { color: var(--danger); }
.pending { border-color: var(--accent); }
.voltage-trace button { display: block; min-height: 34px; font-size: 12px; }
@media (pointer: coarse) { .voltage-trace button { min-height: 44px; } }
</style>
