<script setup lang="ts" generic="T extends string | number | undefined">
import { useTemplateRef } from 'vue'
import UFormField from '@nuxt/ui/components/FormField.vue'
import UInput from '@nuxt/ui/components/Input.vue'

// Labelled input with a 44 px target. The 16 px text stops iOS from zooming in on focus.
// Native attributes (autocomplete, minlength, pattern…) go straight to the input.
defineOptions({ inheritAttrs: false })
defineProps<{ label: string; help?: string }>()
const [model, modifiers] = defineModel<T, 'trim'>()
const field = useTemplateRef<{ inputRef: HTMLInputElement | null }>('field')
defineExpose({ focus: () => field.value?.inputRef?.focus() })
</script>

<template>
  <UFormField :label="label" :help="help" class="form-field min-w-0" :ui="{ label: 'mb-1.5', container: 'mt-0' }">
    <UInput ref="field" v-model="model" :model-modifiers="modifiers" v-bind="$attrs" class="w-full"
      :ui="{ base: 'min-h-11 text-base' }" />
  </UFormField>
</template>
