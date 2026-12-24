<script setup lang="ts">
import { computed } from 'vue'
import { labels, newsLabels, type NewsContent } from './news'
const props = defineProps<{ content: NewsContent; language: 'es' | 'en'; date?: string }>()
const link = computed(() => {
  try {
    const url = new URL(props.content.link)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch { return undefined }
})
</script>
<template>
  <article class="news-article">
    <div class="eyebrow">{{ labels[language][content.topic] }} <time v-if="date">· {{ new Date(date).toLocaleDateString(language) }}</time></div>
    <div :lang="content.language">
      <h2>{{ content.title }}</h2>
      <p>{{ content.summary }}</p>
      <img v-if="content.image" :src="content.image" :alt="content.alt" />
      <div class="news-body">{{ content.body }}</div>
    </div>
    <a v-if="link" :href="link" target="_blank" rel="noopener noreferrer">{{ newsLabels[language].read }} ↗</a>
  </article>
</template>
<style scoped>
.news-article { overflow-wrap: anywhere; line-height: 1.65; font-size: 16px; }
.news-article h2 { margin: 12px 0; font: 700 24px/1.2 'Space Grotesk'; }
.news-article p { color: var(--muted); }
.news-article img { width: 100%; max-height: 48dvh; object-fit: contain; border-radius: 12px; margin-top: 16px; }
.news-body { white-space: pre-wrap; margin-block: 16px; }
.news-article a { color: var(--accent); text-decoration: underline; }
</style>
