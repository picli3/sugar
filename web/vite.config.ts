import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import ui from '@nuxt/ui/vite'

export default defineConfig({
  plugins: [
    vue(),
    ui({
      router: false,
      colorMode: false,
      dts: false,
      autoImport: false,
      components: false,
      ui: { colors: { primary: 'orange', neutral: 'stone' } },
    }),
  ],
  server: { proxy: { '/api': 'http://localhost:3000' } },
})
