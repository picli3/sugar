<script setup lang="ts">
import HelpLink from './HelpLink.vue'
import HelpLinks from './HelpLinks.vue'
import { helpGroups, helpText } from './helpTopics'

defineProps<{ language: 'es' | 'en' }>()
</script>

<template>
  <nav class="help-index" :aria-label="helpText[language].index">
    <h3>{{ helpText[language].index }}</h3>
    <HelpLink topic="home" :language="language" variant="text" />
    <details v-for="group in helpGroups" :key="group.id">
      <summary>{{ group.title[language] }}</summary>
      <HelpLinks :topics="group.topics" :language="language" />
    </details>
  </nav>
</template>

<style scoped>
.help-index { padding-bottom: 8px; border-bottom: 1px solid var(--border); }
h3 { margin: 12px 0 4px; font-weight: 700; }
details { border-top: 1px solid var(--border); }
summary { padding: 10px 0; cursor: pointer; font-weight: 600; }
@media (pointer: coarse) { summary { padding: 13px 0; } }
</style>
