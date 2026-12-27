// Closed list of published help pages (#62). Links are built only from these keys and the language:
// never from project data, identifiers, tokens or the current address.
import type { SettingsSection } from './settingsSections'

type Language = 'es' | 'en'

export const helpTopics = {
  home: { es: 'Índice y búsqueda', en: 'Index and search' },
  access: { es: 'Acceso a la cuenta', en: 'Account access' },
  start: { es: 'Crear o importar', en: 'Create or import' },
  projects: { es: 'Buscar proyectos', en: 'Find projects' },
  previews: { es: 'Miniaturas y avisos', en: 'Previews and updates' },
  lifecycle: { es: 'Mover a la papelera', en: 'Move to trash' },
  canvas: { es: 'Tablero', en: 'Canvas' },
  selection: { es: 'Selección y grupos', en: 'Selection and groups' },
  wiring: { es: 'Conexiones', en: 'Connections' },
  properties: { es: 'Propiedades', en: 'Properties' },
  annotations: { es: 'Textos e imágenes', en: 'Text and images' },
  drafts: { es: 'Guardado y conflictos', en: 'Saving and conflicts' },
  revisions: { es: 'Comparar revisiones', en: 'Compare revisions' },
  restore: { es: 'Restaurar una revisión', en: 'Restore a revision' },
  catalog: { es: 'Buscar bloques', en: 'Find blocks' },
  blocks: { es: 'Crear bloques', en: 'Create blocks' },
  'shared-catalog': { es: 'Catálogo común', en: 'Shared catalog' },
  gallery: { es: 'Galería de imágenes', en: 'Image gallery' },
  kicad: { es: 'Esquemas KiCad', en: 'KiCad schematics' },
  versions: { es: 'Versiones de bloques', en: 'Block versions' },
  trash: { es: 'Recuperar y eliminar', en: 'Restore and delete' },
  roles: { es: 'Roles y permisos', en: 'Roles and permissions' },
  members: { es: 'Colaboradores', en: 'Collaborators' },
  visibility: { es: 'Visibilidad', en: 'Visibility' },
  sharing: { es: 'Compartir e insertar', en: 'Share and embed' },
  viewer: { es: 'Visor de diagramas', en: 'Diagram viewer' },
  export: { es: 'Exportar', en: 'Export' },
  github: { es: 'Sincronizar con GitHub', en: 'Sync with GitHub' },
  profile: { es: 'Perfil y preferencias', en: 'Profile and preferences' },
  security: { es: 'Seguridad de la cuenta', en: 'Account security' },
  privacy: { es: 'Privacidad', en: 'Privacy' },
  data: { es: 'Tus datos y cierre', en: 'Your data and closure' },
  quotas: { es: 'Consumo y cuotas', en: 'Usage and quotas' },
  ai: { es: 'Análisis con IA', en: 'AI analysis' },
  analyses: { es: 'Historial de análisis', en: 'Analysis history' },
  news: { es: 'Novedades y correo', en: 'News and email' },
  unsubscribe: { es: 'Cancelar suscripción', en: 'Unsubscribe' },
  yaml: { es: 'Editor YAML', en: 'YAML editor' },
  nodes: { es: 'Nodos y bloques', en: 'Nodes and blocks' },
  ports: { es: 'Puertos', en: 'Ports' },
  edges: { es: 'Cables', en: 'Wires' },
  power: { es: 'Alimentación POWER', en: 'POWER supplies' },
  logic: { es: 'Niveles lógicos', en: 'Logic levels' },
  converters: { es: 'Compatibilidad y conversores', en: 'Compatibility and converters' },
  warnings: { es: 'Avisos de voltaje', en: 'Voltage warnings' },
  gpio: { es: 'GPIO sin alimentación', en: 'Unpowered GPIO' },
  electrical: { es: 'Configuración eléctrica', en: 'Electrical settings' },
  margins: { es: 'Márgenes eléctricos', en: 'Electrical margins' },
} as const satisfies Record<string, Record<Language, string>>

export type HelpTopic = keyof typeof helpTopics

export const helpText = {
  es: { help: 'Ayuda', index: 'Temas de ayuda', newTab: 'se abre en otra pestaña' },
  en: { help: 'Help', index: 'Help topics', newTab: 'opens in a new tab' },
} as const satisfies Record<Language, Record<string, string>>

// Unknown keys fall back to the index instead of becoming part of an address.
export function helpUrl(topic: HelpTopic, language: Language) {
  const base = language === 'en' ? '/docs/en/' : '/docs/'
  return topic === 'home' || !Object.hasOwn(helpTopics, topic) ? base : base + topic + '.html'
}

export const helpGroups: { id: string; title: Record<Language, string>; topics: HelpTopic[] }[] = [
  { id: 'projects', title: { es: 'Proyectos', en: 'Projects' }, topics: ['start', 'projects', 'previews', 'lifecycle', 'trash'] },
  { id: 'editor', title: { es: 'Tablero y revisiones', en: 'Canvas and revisions' }, topics: ['canvas', 'selection', 'wiring', 'properties', 'annotations', 'drafts', 'revisions', 'restore', 'export'] },
  { id: 'electrical', title: { es: 'Puertos y voltajes', en: 'Ports and voltages' }, topics: ['ports', 'power', 'logic', 'converters', 'warnings', 'gpio', 'electrical', 'margins'] },
  { id: 'yaml', title: { es: 'YAML', en: 'YAML' }, topics: ['yaml', 'nodes', 'edges'] },
  { id: 'library', title: { es: 'Biblioteca y galería', en: 'Library and gallery' }, topics: ['catalog', 'blocks', 'shared-catalog', 'versions', 'kicad', 'gallery'] },
  { id: 'sharing', title: { es: 'Compartir y colaborar', en: 'Sharing and collaboration' }, topics: ['sharing', 'viewer', 'visibility', 'members', 'roles', 'github'] },
  { id: 'ai', title: { es: 'Inteligencia artificial', en: 'Artificial intelligence' }, topics: ['ai', 'analyses'] },
  { id: 'account', title: { es: 'Cuenta', en: 'Account' }, topics: ['access', 'profile', 'security', 'privacy', 'data', 'quotas', 'news', 'unsubscribe'] },
]

// Sections without a published page have no links.
export const settingsHelp: Record<SettingsSection, HelpTopic[]> = {
  profile: ['profile'],
  security: ['security'],
  github: ['github'],
  privacy: ['privacy', 'data'],
  notifications: ['news', 'unsubscribe'],
  storage: ['quotas'],
  mail: [],
  ai: ['ai', 'quotas'],
  audit: [],
  news: ['news'],
}
