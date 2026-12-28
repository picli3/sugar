<script setup lang="ts">
import UCheckbox from '@nuxt/ui/components/Checkbox.vue'

// Without a `name` the checkbox renders no native input, so `required` would not block a form.
// Forms that need the box ticked must disable their submit button instead.
defineProps<{ label: string; disabled?: boolean }>()
const model = defineModel<boolean>({ required: true })
</script>

<template>
  <UCheckbox v-model="model" :label="label" :disabled="disabled" size="xl"
    :ui="{ base: 'ring-[color:var(--text-muted)]', container: 'mt-3', wrapper: 'ms-0 flex-1 min-w-0', label: 'check-label cursor-pointer py-3 ps-2.5 text-sm' }" />
</template>
