<script setup lang="ts">
// Standard "sidebar" glyph (Lucide panel-left-close / panel-left-open, ISC license).
defineProps<{ open: boolean }>()
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M9 3v18" />
    <path v-if="open" d="m16 15-3-3 3-3" />
    <path v-else d="m14 9 3 3-3 3" />
  </svg>
</template>
