import { sessionRequest } from './sessionRequest.ts'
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

export type NewsContent = {
  title: string; summary: string; body: string; topic: Topic; language: 'es' | 'en'
  alt: string; image?: string; link: string
}
export type NewsPost = {
  id: string; version: number; state: 'draft' | 'published' | 'withdrawn'
  content: NewsContent; published_at?: string; unread?: boolean
}
export const newsLabels = {
  es: {
    title: 'Novedades', new: 'Nueva publicación', edit: 'Editar', publish: 'Publicar en Sugar',
    update: 'Actualizar publicación', withdraw: 'Retirar', preview: 'Vista previa', draft: 'Borrador',
    published: 'Publicada', withdrawn: 'Retirada', back: 'Volver', more: 'Ver más', empty: 'Sin novedades',
    save: 'Guardar borrador', discard: '¿Descartar los cambios sin guardar?', name: 'Título', summary: 'Resumen',
    body: 'Contenido', topic: 'Categoría', language: 'Idioma de la publicación', link: 'Enlace HTTPS opcional',
    alt: 'Descripción de la portada', image: 'Portada opcional · PNG, JPEG o WebP hasta 1 MB', remove: 'Quitar portada',
    read: 'Más información', confirm: 'Este cambio afecta al historial de Sugar. No se enviarán correos. ¿Continuar?',
    notice: 'Todos los usuarios verán el texto en el idioma original. El envío por correo se aprueba por separado.',
    compact: 'Vista móvil', desktop: 'Vista de escritorio', close: 'Cerrar', all: 'Todas las categorías',
    history: 'Ver todas las novedades', mark: 'Marcar todas como leídas', unread: 'Sin leer', retry: 'Reintentar',
  },
  en: {
    title: 'News', new: 'New post', edit: 'Edit', publish: 'Publish in Sugar',
    update: 'Update post', withdraw: 'Withdraw', preview: 'Preview', draft: 'Draft',
    published: 'Published', withdrawn: 'Withdrawn', back: 'Back', more: 'Load more', empty: 'No news yet',
    save: 'Save draft', discard: 'Discard unsaved changes?', name: 'Title', summary: 'Summary',
    body: 'Content', topic: 'Category', language: 'Post language', link: 'Optional HTTPS link',
    alt: 'Cover description', image: 'Optional cover · PNG, JPEG or WebP up to 1 MB', remove: 'Remove cover',
    read: 'Learn more', confirm: 'This changes the Sugar feed. No email will be sent. Continue?',
    notice: 'Everyone sees the original language. Sending email requires separate approval.',
    compact: 'Mobile preview', desktop: 'Desktop preview', close: 'Close', all: 'All categories',
    history: 'See all news', mark: 'Mark all as read', unread: 'Unread', retry: 'Retry',
  },
}
