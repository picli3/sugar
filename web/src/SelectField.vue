<script setup lang="ts" generic="T extends string | number">
import UFormField from '@nuxt/ui/components/FormField.vue'
import USelect from '@nuxt/ui/components/Select.vue'

defineProps<{ label: string; disabled?: boolean; items: { value: T; label: string }[] }>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <UFormField :label="label" class="form-field min-w-0" :ui="{ label: 'mb-1.5', container: 'mt-0' }">
    <USelect :disabled="disabled" :model-value="(model as string | number)" :items="(items as { value: string | number; label: string }[])" :portal="false"
      class="min-h-11 w-full text-base" :ui="{ item: 'min-h-11', content: 'max-h-[55dvh]' }" @update:model-value="model = $event as T" />
  </UFormField>
</template>
