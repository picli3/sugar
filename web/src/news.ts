import { sessionRequest } from './sessionRequest'
export const topics = ['features', 'updates', 'tutorials'] as const
export type Topic = typeof topics[number]
export const choices = (enabled: boolean) => ({ features: enabled, updates: enabled, tutorials: enabled })
export const labels = {
  es: {
    features: 'Nuevas funcionalidades', updates: 'Mejoras y actualizaciones', tutorials: 'Tutoriales y recomendaciones',
    email: 'Recibir novedades por correo', hint: 'Opcional. Puedes desmarcar todas o cambiar tu selección en Configuración. La campana y los correos de seguridad seguirán activos.',
    save: 'Guardar preferencias', saved: 'Preferencias guardadas', retry: 'Volver a cargar', failed: 'No se pudo completar la operación.',
    unsubscribe: 'Dejar de recibir esta categoría', allOff: 'Cancelar todas las novedades', done: 'Baja confirmada', back: 'Volver a Sugar',
  },
  en: {
    features: 'New features', updates: 'Improvements and updates', tutorials: 'Tutorials and recommendations',
    email: 'Receive news by email', hint: 'Optional. Uncheck all or change your selection in Settings. In-app notices and security emails will stay active.',
    save: 'Save preferences', saved: 'Preferences saved', retry: 'Reload', failed: 'Could not complete this action.',
    unsubscribe: 'Unsubscribe from this category', allOff: 'Unsubscribe from all news', done: 'Unsubscribed', back: 'Back to Sugar',
  },
}
export async function newsApi(path: string, method = 'GET', body?: unknown) {
  const response = await sessionRequest('/api/' + path, { method,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  if (!response.ok) throw Error((await response.json()).error)
  return response.json()
}
