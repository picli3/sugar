<script setup lang="ts">
import { computed } from 'vue'
import { messages } from './i18n'
import { formatQuota, quotaUsage } from './quota'

const props = defineProps<{
  label: string
  language: 'es' | 'en'
  used?: string | number
  total?: number
  bytes?: boolean
}>()
const text = computed(() => messages[props.language])
const usage = computed(() => quotaUsage(props.used, props.total))
const status = computed(() => {
  const label = usage.value?.label
  return label === 'over' ? text.value.quotaOver : label === 'none' ? text.value.quotaNone : label
})
const values = computed(() => [
  { label: text.value.quotaUsed, value: props.used },
  { label: text.value.quotaAvailable, value: usage.value?.available },
  { label: text.value.quotaTotal, value: props.total },
].map(({ label, value }) => ({
  label, compact: formatQuota(value, props.language, props.bytes),
  exact: formatQuota(value, props.language, props.bytes, true),
})))
const description = computed(() => values.value.map(item => item.label + ' ' + item.exact).join(', '))
</script>

<template>
  <div class="quota-meter" :class="{ 'at-limit': usage && !usage.available }">
    <div class="quota-caption">
      <strong>{{ label }}</strong>
      <span>{{ status }}</span>
    </div>
    <progress v-if="usage" :aria-label="label" :aria-valuetext="description" :value="usage.percent" max="100" />
    <dl>
      <div v-for="item in values" :key="item.label" :title="item.exact">
        <dt>{{ item.label }}</dt>
        <dd>{{ item.compact }}</dd>
      </div>
    </dl>
  </div>
</template>

<style>
.quota-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  gap: 18px 26px;
  margin-block: 16px;
}
.quota-meter {
  --fill: var(--accent);
  min-width: 0;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.quota-meter.at-limit { --fill: var(--danger); }
.quota-caption { display: flex; gap: 8px; justify-content: space-between; flex-wrap: wrap; font-size: 14px; }
.quota-caption span { color: var(--fill); font-weight: 600; }
.quota-meter progress {
  display: block;
  appearance: none;
  width: 100%;
  height: 10px;
  margin-block: 8px;
  border: 0;
  border-radius: 10px;
  overflow: hidden;
  background: var(--border);
  accent-color: var(--fill);
}
.quota-meter progress::-webkit-progress-bar { background: var(--border); }
.quota-meter progress::-webkit-progress-value { background: var(--fill); border-radius: 10px; }
.quota-meter progress::-moz-progress-bar { background: var(--fill); border-radius: 10px; }
.quota-meter dl { display: flex; justify-content: space-between; gap: 6px; flex-wrap: wrap; color: var(--muted); font-size: 12px; line-height: 1.4; }
.quota-meter dl div:nth-child(2) { text-align: center; }
.quota-meter dl div:last-child { text-align: right; }
.quota-meter dd { font-size: 13px; font-weight: 600; }
</style>
