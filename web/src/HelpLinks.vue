<script setup lang="ts">
import HelpLink from './HelpLink.vue'
import { helpText, type HelpTopic } from './helpTopics'

defineProps<{ topics: HelpTopic[]; language: 'es' | 'en' }>()
</script>

<template>
  <div v-if="topics.length" class="help-links" role="group" :aria-label="helpText[language].help">
    <HelpLink v-for="topic in topics" :key="topic" :topic="topic" :language="language" variant="text" />
  </div>
</template>

<style>
.help-links { display: flex; flex: none; flex-wrap: wrap; gap: 2px 16px; margin-block: 4px 10px; min-width: 0; }
</style>
