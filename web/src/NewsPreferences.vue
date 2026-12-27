<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { choices, labels, newsApi, topics } from './news'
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
  <section class="news-prefs" :class="{ 'content-card': !registration && !token }">
    <template v-if="token">
      <h1>{{ text.email }}</h1>
      <p v-if="saved" role="status">{{ text.done }}</p>
      <div v-else class="header-actions">
        <button class="secondary" :disabled="busy" @click="submit('topic')">{{ text.unsubscribe }}</button>
        <button class="secondary" :disabled="busy" @click="submit('all')">{{ text.allOff }}</button>
      </div>
      <HelpLinks :topics="['unsubscribe']" :language="language" />
      <a class="link-button" href="/">{{ text.back }}</a>
    </template>
    <template v-else>
      <fieldset :disabled="busy || (!registration && revision === undefined)">
        <legend>{{ text.email }}</legend>
        <label v-for="topic in topics" :key="topic">
          <input type="checkbox" v-model="model[topic]" @change="saved = false" />{{ text[topic] }}
        </label>
        <p class="hint">{{ text.hint }}</p>
      </fieldset>
      <button v-if="!registration" class="primary" :disabled="busy || revision === undefined" @click="submit('save')">{{ text.save }}</button>
      <p v-if="saved" role="status">{{ text.saved }}</p>
    </template>
    <p v-if="failure" role="alert" class="message error">{{ failure }}</p>
    <button v-if="failure && !token" class="secondary" :disabled="busy" @click="submit('load')">{{ text.retry }}</button>
  </section>
</template>
<style>
.news-prefs fieldset { margin-block: 12px; }
.news-prefs legend { font-weight: 700; }
.news-prefs fieldset label { display: flex; align-items: center; gap: 10px; min-height: 44px; margin: 0; font-size: 14px; }
.news-prefs fieldset label input[type=checkbox] { width: 20px; height: 20px; flex: none; margin: 0; accent-color: var(--accent); }
.news-prefs button { white-space: normal; min-height: 44px; }
</style>
