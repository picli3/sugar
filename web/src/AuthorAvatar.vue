<script setup lang="ts">
import { UserIcon } from '@heroicons/vue/24/solid'
import { authorInitials } from './textAuthors'

// Decorative: the public name is always written next to it.
defineProps<{ name?: string | null; image?: string | null }>()
</script>

<template>
  <span class="author-avatar" aria-hidden="true">
    <img v-if="image" :src="image" alt="" draggable="false">
    <template v-else-if="authorInitials(name)">{{ authorInitials(name) }}</template>
    <UserIcon v-else />
  </span>
</template>

<style scoped>
.author-avatar { display: inline-grid; place-items: center; flex: none; width: var(--avatar-size, 20px); height: var(--avatar-size, 20px); overflow: hidden; border-radius: 50%; font-size: calc(var(--avatar-size, 20px) * 0.42); font-weight: 600; font-style: normal; line-height: 1; background: var(--accent-primary-soft); color: var(--accent-primary-text); }
.author-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
.author-avatar svg { width: 65%; height: 65%; }
</style>
