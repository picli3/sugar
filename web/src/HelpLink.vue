<script setup lang="ts">
import { computed } from 'vue'
import { ArrowTopRightOnSquareIcon, BookOpenIcon } from '@heroicons/vue/24/outline'
import { helpText, helpTopics, helpUrl, type HelpTopic } from './helpTopics'

const props = withDefaults(defineProps<{ topic: HelpTopic; language: 'es' | 'en'; variant?: 'icon' | 'text' | 'nav' }>(), { variant: 'icon' })
const text = computed(() => helpText[props.language])
const title = computed(() => helpTopics[props.topic][props.language])
const label = computed(() => `${text.value.help}: ${title.value} (${text.value.newTab})`)
</script>

<template>
  <!-- Enter must open the link even inside panels that use it to apply their fields. -->
  <a :class="'help-' + variant" :href="helpUrl(topic, language)" target="_blank" rel="noopener noreferrer"
    referrerpolicy="no-referrer" :aria-label="label" :title="label" @keydown.enter.stop>
    <template v-if="variant === 'nav'">
      <span class="help-nav-icon"><BookOpenIcon class="ui-icon" aria-hidden="true" /></span>{{ text.help }}
      <ArrowTopRightOnSquareIcon class="help-external" aria-hidden="true" />
    </template>
    <template v-else>
      <BookOpenIcon class="ui-icon" aria-hidden="true" /><template v-if="variant === 'text'">{{ title }}</template>
    </template>
  </a>
</template>

<style>
.help-icon, .help-text { color: var(--muted); text-decoration: none; border-radius: 6px; }
.help-icon { display: inline-grid; place-items: center; flex: none; width: 32px; height: 32px; }
.help-text { display: inline-flex; align-items: center; gap: 5px; min-height: 32px; font-size: 13px; font-weight: 500; line-height: 1.35; overflow-wrap: anywhere; }
.help-text .ui-icon { width: 16px; height: 16px; }
.help-icon:hover, .help-text:hover { color: var(--accent); }
.help-text:hover { text-decoration: underline; text-underline-offset: 3px; }
.help-heading { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
.help-heading.help-heading > :is(h1, h2, h3) { margin-block: 0; }
.board-exports .help-text { min-height: 44px; padding: 8px 12px; border-top: 1px solid var(--border); border-radius: 0; }
.embed-header .help-icon { display: inline-grid; margin-left: auto; color: var(--muted); }

/* Match the buttons of the sidebar in its three layouts. */
.sidebar nav .help-nav {
  display: flex; align-items: center; gap: 12px; width: 100%; padding: 11px 14px;
  border-radius: 8px; color: var(--text-secondary); font-size: 15px; font-weight: 500; text-decoration: none;
}
.sidebar nav .help-nav:hover { background: var(--bg-surface-subtle); color: var(--text-primary); }
.sidebar nav .help-nav:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.help-nav-icon { width: 20px; flex: none; font-size: 19px; text-align: center; }
.help-nav .help-nav-icon .ui-icon { width: 22px; height: 22px; }
.help-external { width: 14px; height: 14px; margin-left: auto; }
.sidebar.collapsed nav .help-nav { justify-content: center; height: 48px; padding: 12px; margin: 5px 0; font-size: 0; }
.sidebar.collapsed .help-external { display: none; }
.sidebar.mobile-nav nav .help-nav { min-height: 48px; }

@media (pointer: coarse) {
  .help-icon { width: 44px; height: 44px; }
  .help-text { min-height: 44px; }
}
</style>
