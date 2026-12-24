import { createApp } from 'vue'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import './style.css'

// Keep the public embed independent of the editor and its UI plugins.
if (window.location.pathname.startsWith('/embed/')) {
  import('./EmbedViewer.vue').then(({ default: viewer }) => createApp(viewer).mount('#app'))
} else {
  Promise.all([import('./App.vue'), import('@nuxt/ui/vue-plugin')])
    .then(([{ default: app }, { default: ui }]) => createApp(app).use(ui).mount('#app'))
}
