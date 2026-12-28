import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import ui from '@nuxt/ui/vite'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'

// Compiles the real components and modules without a browser or an open port.
export async function componentLoader(t) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom',
    plugins: [vue(), ui({ router: false, colorMode: false, dts: false, autoImport: false, components: false })],
    ssr: { noExternal: ['@nuxt/ui'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  t.after(() => server.close())
  const load = name => server.ssrLoadModule('/src/' + name)
  return { load, render: async (name, props) => renderToString(createSSRApp((await load(name)).default, props)) }
}
