<script setup lang="ts">
import { computed, ref } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { messages } from './i18n'
import HelpLinks from './HelpLinks.vue'

const props = defineProps<{ language: 'es' | 'en' }>()
const modal = ref<HTMLDialogElement>()
const mac = /Mac|iPhone|iPad|iPod/.test(navigator.platform)
const mod = mac ? '⌘' : 'Ctrl'
const copy = computed(() => messages[props.language])
const groups = computed(() => {
  const es = props.language === 'es'
  return [
    { title: es ? 'Edición' : 'Editing', rows: [
      [es ? 'Deshacer' : 'Undo', mod, 'Z'],
      [es ? 'Rehacer' : 'Redo', mod, 'Shift', 'Z'],
      [es ? 'Copiar' : 'Copy', mod, 'C'],
      [es ? 'Cortar' : 'Cut', mod, 'X'],
      [es ? 'Pegar' : 'Paste', mod, 'V'],
      [copy.value.duplicateNode, mod, 'D'],
      [es ? 'Eliminar selección' : 'Delete selection', mac ? '⌫' : es ? 'Supr' : 'Delete'],
      [copy.value.save, mod, 'S'],
    ] },
    { title: es ? 'Selección y movimiento' : 'Selection and movement', rows: [
      [es ? 'Añadir o quitar de la selección' : 'Toggle selection', 'Shift', es ? 'Clic' : 'Click'],
      [es ? 'Seleccionar un área' : 'Select an area', 'Shift', es ? 'Arrastrar' : 'Drag'],
      [es ? 'Seleccionar todo' : 'Select all', mod, 'A'],
      [es ? 'Enfocar elemento' : 'Focus element', 'Tab'],
      [es ? 'Seleccionar elemento' : 'Select element', 'Enter'],
      [es ? 'Mover bloque' : 'Move block', '← ↑ ↓ →'],
      [es ? 'Mover más rápido' : 'Move faster', 'Shift', '← ↑ ↓ →'],
      [es ? 'Deseleccionar' : 'Deselect', 'Esc'],
    ] },
    { title: es ? 'Organización' : 'Organization', rows: [
      [es ? 'Agrupar' : 'Group', mod, 'G'],
      [es ? 'Desagrupar' : 'Ungroup', mod, 'Shift', 'G'],
      [es ? 'Bloquear o liberar posición' : 'Toggle position lock', 'L'],
      [es ? 'Alinear al borde' : 'Align to edge', mac ? '⌥' : 'Alt', '← ↑ ↓ →'],
      [es ? 'Centrar en X' : 'Center on X', mac ? '⌥' : 'Alt', 'Shift', '←'],
      [es ? 'Centrar en Y' : 'Center on Y', mac ? '⌥' : 'Alt', 'Shift', '↑'],
      [es ? 'Distribuir horizontalmente' : 'Distribute horizontally', 'Shift', 'H'],
      [es ? 'Distribuir verticalmente' : 'Distribute vertically', 'Shift', 'V'],
    ] },
    { title: es ? 'Navegación' : 'Navigation', rows: [
      [copy.value.canvasZoomIn, mod, '+'],
      [copy.value.canvasZoomOut, mod, '−'],
      [es ? 'Zoom al 100 %' : 'Zoom to 100%', mod, '0'],
      [es ? 'Ajustar diagrama' : 'Fit diagram', 'F'],
      [es ? 'Centrar selección' : 'Fit selection', 'Shift', 'F'],
      [es ? 'Desplazar tablero' : 'Pan canvas', es ? 'Espacio' : 'Space', es ? 'Arrastrar' : 'Drag'],
    ] },
    { title: es ? 'Paneles y herramientas' : 'Panels and tools', rows: [
      [copy.value.blocks, 'B'],
      [copy.value.properties, 'P'],
      ['YAML', 'Y'],
      [copy.value.history, 'H'],
      [copy.value.projectSettings, mod, ','],
      [copy.value.aiReview, 'I'],
      [copy.value.searchBlocks, mod, 'K'],
      [copy.value.keyboardShortcuts, '?'],
    ] },
  ]
})
defineExpose({ open: () => modal.value?.showModal() })
</script>

<template>
  <dialog ref="modal" aria-labelledby="shortcuts-title" @click.self="modal?.close()">
    <div class="shortcut-body">
      <header>
        <h2 id="shortcuts-title">{{ copy.keyboardShortcuts }}</h2>
        <button type="button" class="secondary" :aria-label="copy.close" autofocus @click="modal?.close()"><XMarkIcon class="ui-icon" /></button>
      </header>
      <div class="shortcut-groups">
        <section v-for="group in groups" :key="group.title">
          <h3>{{ group.title }}</h3>
          <dl>
            <div v-for="[label, ...keys] in group.rows" :key="label">
              <dt>{{ label }}</dt>
              <dd><kbd v-for="key in keys" :key="key">{{ key }}</kbd></dd>
            </div>
          </dl>
        </section>
      </div>
      <p>{{ language === 'es' ? 'El historial de edición y las copias se conservan mientras tengas abierto el proyecto. En los campos de texto se usan los atajos del navegador.' : 'Editing history and copied blocks last while the project is open. Text fields use browser shortcuts.' }}</p>
      <HelpLinks :topics="['canvas', 'selection']" :language="language" />
    </div>
  </dialog>
</template>

<style scoped>
dialog { margin: auto; padding: 0; width: min(720px, 94vw); max-height: 90dvh; border-radius: 18px; background: var(--surface); color: var(--text); border: 1px solid var(--border); }
dialog::backdrop { background: #15120f88; }
.shortcut-body { padding: 0 clamp(14px, 3vw, 26px) 20px; font-size: 14px; }
header, dl > div, dd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
header { position: sticky; top: 0; background: var(--surface); padding: 14px 0; }
header button { padding: 0; width: 44px; height: 44px; justify-content: center; }
h2 { font: 700 21px 'Inter', sans-serif; }
h3 { color: var(--accent); font-weight: 700; margin-bottom: 6px; }
.shortcut-groups { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,275px),1fr)); gap: 22px 34px; }
dl > div { border-bottom: 1px solid var(--border); min-height: 42px; padding: 6px 0; }
dd { gap: 4px; margin: 0; }
kbd { font-size: 13px; font-weight: 600; padding: 3px 7px; border: 1px solid var(--border); border-bottom-width: 2px; background: var(--surface2); border-radius: 6px; white-space: nowrap; }
p { color: var(--muted); font-size: 13px; line-height: 1.5; margin: 18px 0 0; }
@media (min-width: 690px) {
  dl > div { min-height: 36px; padding: 3px 0; }
  .shortcut-groups { row-gap: 14px; }
}
</style>
