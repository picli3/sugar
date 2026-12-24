<script setup lang="ts">
import { computed } from 'vue'
import { aiMessages, type AiUsage } from './ai'
import QuotaMeter from './QuotaMeter.vue'

const props = defineProps<{ budget: AiUsage; language: 'es' | 'en' }>()
const text = computed(() => aiMessages[props.language])
const scopes = ['user', 'platform'] as const
</script>

<template>
  <div class="hint" aria-live="polite">
    <div v-for="scope in scopes" :key="scope" class="ai-quota-group">
      <strong>{{ scope === 'user' ? text.aiAccount : text.aiPlatform }}</strong>
      <div class="quota-grid">
        <QuotaMeter :label="text.aiRequests" :language="language" :used="budget[scope].requests"
          :total="scope === 'user' ? budget.limits.userRequests : budget.limits.globalRequests" />
        <QuotaMeter :label="text.aiTokens" :language="language" :used="budget[scope].tokens"
          :total="scope === 'user' ? budget.limits.userTokens : budget.limits.globalTokens" />
      </div>
    </div>
    <p>{{ text.aiQuotaReset }} · {{ new Date(budget.resetsAt).toLocaleString(language) }}</p>
    <p>{{ text.aiQuotaHint }}</p>
  </div>
</template>

<style scoped>
.ai-quota-group { margin-top: 14px; }
.ai-quota-group .quota-grid { margin-top: 8px; }
</style>
