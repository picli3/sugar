<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { choices, labels, newsApi, topics } from './news'
import UButton from '@nuxt/ui/components/Button.vue'
import CheckField from './CheckField.vue'
import HelpLinks from './HelpLinks.vue'
const props = defineProps<{ language: 'es' | 'en'; registration?: boolean; token?: string }>()
const model = defineModel<ReturnType<typeof choices>>({ default: () => choices(false) })
const text = computed(() => labels[props.language])
const revision = ref<number>()
const busy = ref(false), saved = ref(false), failure = ref('')
async function submit(action: 'load' | 'save' | 'topic' | 'all') {
  busy.value = true
  saved.value = false
  failure.value = ''
  try {
    if (props.token) await newsApi('news/unsubscribe', 'POST', { token: props.token, all: action === 'all' })
    else {
      const result = action === 'load' ? await newsApi('me/news')
        : await newsApi('me/news', 'PUT', { revision: revision.value, choices: model.value })
      model.value = result.choices
      revision.value = result.revision
    }
    saved.value = action !== 'load'
  } catch (err) { failure.value = err instanceof Error ? err.message : text.value.failed }
  finally { busy.value = false }
}
onMounted(() => { if (!props.registration && !props.token) void submit('load') })
</script>

<template>
  <section class="news-prefs" :class="{ 'content-card sugar-ui': !registration && !token }">
    <template v-if="token">
      <h1>{{ text.email }}</h1>
      <p v-if="saved" role="status">{{ text.done }}</p>
      <div v-else class="header-actions">
        <UButton color="neutral" variant="outline" class="min-h-11" :disabled="busy" @click="submit('topic')">{{ text.unsubscribe }}</UButton>
        <UButton color="neutral" variant="outline" class="min-h-11" :disabled="busy" @click="submit('all')">{{ text.allOff }}</UButton>
      </div>
      <HelpLinks :topics="['unsubscribe']" :language="language" />
      <a class="link-button" href="/">{{ text.back }}</a>
    </template>
    <template v-else>
      <fieldset :disabled="busy || (!registration && revision === undefined)">
        <legend>{{ text.email }}</legend>
        <CheckField v-for="topic in topics" :key="topic" v-model="model[topic]" :label="text[topic]" @update:model-value="saved = false" />
        <p class="hint">{{ text.hint }}</p>
      </fieldset>
      <UButton v-if="!registration" class="min-h-11" :disabled="busy || revision === undefined" @click="submit('save')">{{ text.save }}</UButton>
      <p v-if="saved" role="status">{{ text.saved }}</p>
    </template>
    <p v-if="failure" role="alert" class="message error">{{ failure }}</p>
    <UButton v-if="failure && !token" color="neutral" variant="outline" class="min-h-11" :disabled="busy" @click="submit('load')">{{ text.retry }}</UButton>
  </section>
</template>
<style>
.news-prefs fieldset { margin-block: 12px; }
.news-prefs legend { font-weight: 700; }
</style>
