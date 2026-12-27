<script setup lang="ts">
import { computed, ref } from 'vue'
import { BoltIcon, ChevronRightIcon } from '@heroicons/vue/24/outline'
import type { Diagram } from './types'
import { checkLabel, diagnostics, severity, symbol, voltageText, volts, type VoltageTarget } from './voltageDiagnostics'
import type { VoltageGraph } from './voltageGraph.js'
import HelpLinks from './HelpLinks.vue'

const props = defineProps<{ doc: Diagram; graph: VoltageGraph; language: 'es' | 'en'; edgeId?: string }>()
const emit = defineEmits<{ locate: [target: VoltageTarget] }>()
const t = computed(() => voltageText[props.language])
const items = computed(() => diagnostics(props.doc, props.graph, props.edgeId))
const faults = computed(() => items.value.filter(x => severity(x.status) === 'fault').length)
const pending = computed(() => items.value.filter(x => severity(x.status) === 'pending').length)
const button = ref<HTMLButtonElement>()
const opened = ref(false)
function close() {
  opened.value = false
  button.value?.focus()
}
function blur(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) opened.value = false
}
</script>

<template>
  <section v-if="edgeId ? items.length : graph.edges.size || items.length" class="voltage-report"
    :class="{ floating: !edgeId }" @focusout="blur" @keydown.esc.stop="close">
    <button v-if="!edgeId" ref="button" type="button" class="badge" :title="t.title" :aria-expanded="opened"
      :aria-label="t.title + ' · ' + t.faults + ' ' + faults + ' · ' + t.pending + ' ' + pending"
      @click="opened = !opened">
      <BoltIcon class="ui-icon" aria-hidden="true" /><span class="caption">{{ t.title }}</span>
      <span v-if="faults" class="fault">! {{ faults }}</span>
      <span v-if="pending" class="pending">? {{ pending }}</span>
      <span v-if="!items.length">✓</span>
    </button>
    <div v-if="opened || edgeId" class="reports" tabindex="-1">
      <header v-if="!edgeId" aria-live="polite">
        <strong>{{ t.title }}</strong>
        <span v-if="!items.length">{{ t.clear }}</span>
        <span v-else>{{ t.faults }} {{ faults }} · {{ t.pending }} {{ pending }}</span>
      </header>
      <HelpLinks class="report-help" :topics="['warnings', 'gpio', 'margins']" :language="language" />
      <article v-for="(item,i) in items" :key="i">
        <strong :class="severity(item.status)">{{ symbol(item.status) }} {{ t[item.status] }}</strong>
        <p v-if="t.tips[item.status]">{{ t.tips[item.status] }}</p>
        <section v-if="item.electrical" class="margins">
          <b>{{ t.margins }}</b>
          <template v-for="end in item.ends" :key="end.node">
            <p v-if="end.conditions">{{ end.label }} · {{ end.conditions }}</p>
          </template>
          <div v-if="item.electrical.pull !== undefined">Pull-up · {{ item.electrical.pull }} V</div>
          <template v-for="(check,j) in item.electrical.checks" :key="j">
            <strong v-if="!j || check.reverse !== item.electrical.checks[j-1].reverse">{{ item.ends[check.reverse ? 1 : 0].label }} → {{ item.ends[check.reverse ? 0 : 1].label }}</strong>
            <div :class="{ fault: check.margin !== undefined && check.margin < 0 || check === item.electrical.fault }">{{ checkLabel(check, language, item.electrical.pull) }}</div>
          </template>
        </section>
        <button v-for="end in item.ends" :key="end.node" type="button" class="endpoint"
          :title="t.go" @click="opened = false; emit('locate', end)">
          <span>{{ end.label }}</span><b>{{ volts(end.reading) }}</b><ChevronRightIcon class="ui-icon" aria-hidden="true" />
        </button>
      </article>
    </div>
  </section>
</template>

<style scoped>
.voltage-report { color: var(--text); font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
.floating { position: absolute; right: 12px; top: 12px; z-index: 5; }
.voltage-report button { display: flex; align-items: center; gap: 8px; min-height: 44px; margin: 0; color: var(--text); font-size: 13px; }
.badge, .reports { border-radius: 12px; background: var(--surface); border: 1px solid var(--border); }
.voltage-report .badge { padding: 0 12px; font-weight: 600; }
.floating .reports { position: absolute; z-index: 1; right: 0; top: calc(100% + 6px); width: min(340px,calc(100cqw - 24px)); max-height: calc(100cqh - 84px); overflow-y: auto; overscroll-behavior: contain; box-shadow: 0 10px 32px #0002; }
header, article { padding: 12px; }
header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; position: sticky; top: 0; background: var(--surface); }
header span, p { font-size: 12px; color: var(--muted); margin: 0; }
.floating article { border-top: 1px solid var(--border); }
.reports .report-help { margin: 0; padding: 4px 12px; }
.margins { font-size: 12px; padding: 8px 0; font-variant-numeric: tabular-nums; }
.margins strong { display: block; margin: 6px 0 3px; }
.fault { color: var(--danger); }
.pending { color: var(--accent); }
.voltage-report .endpoint { width: 100%; padding: 6px 8px; margin-top: 5px; background: var(--bg); border-radius: 8px; text-align: left; white-space: normal; }
.endpoint span { flex: 1; min-width: 0; }
.endpoint svg { width: 15px; }
.voltage-report button:hover, .voltage-report button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
@container (max-width: 450px) { .caption { display: none; } }
</style>
