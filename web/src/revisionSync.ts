// Detects revisions saved by someone else while a project is open (#99). Only metadata of the latest
// revision is polled; the document is downloaded once, when it can replace a board without own changes.
export const revisionPollMs = 15_000
const metadataTimeoutMs = 10_000, documentTimeoutMs = 60_000

export type RemoteRevision = { revision: number; author: string | null }
// `busy` covers short operations: they are neither interrupted nor announced, the next check decides.
export type BoardState = 'clean' | 'edited' | 'busy'

type Listen = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>
type Options<T extends { revision: number }> = {
  latest: (signal: AbortSignal) => Promise<RemoteRevision | undefined>
  load: (signal: AbortSignal) => Promise<T>
  base: () => number
  state: () => BoardState
  apply: (document: T) => void
  // null: there is nothing newer than the base revision of the board.
  announce: (remote: RemoteRevision | null) => void
  denied: () => void
  page?: Listen & { hidden: boolean }
  host?: Listen
}

export function startRevisionSync<T extends { revision: number }>({ latest, load, base, state, apply, announce, denied, page = document, host = window }: Options<T>) {
  let active: AbortController | undefined, stopped = false

  async function request<R>(controller: AbortController, limit: number, send: (signal: AbortSignal) => Promise<R>) {
    const timer = setTimeout(() => controller.abort(), limit)
    try { return await send(controller.signal) } finally { clearTimeout(timer) }
  }
  async function compare(controller: AbortController) {
    const remote = await request(controller, metadataTimeoutMs, latest)
    if (stopped) return
    if (!remote || remote.revision <= base()) return announce(null)
    const before = state()
    if (before === 'edited') announce(remote)
    if (before !== 'clean') return
    const document = await request(controller, documentTimeoutMs, load)
    if (stopped) return
    // The person may have edited, saved or reloaded during the download.
    if (document.revision <= base()) return
    const after = state()
    if (after === 'edited') announce({ revision: document.revision, author: document.revision === remote.revision ? remote.author : null })
    if (after !== 'clean') return
    apply(document)
    announce(null)
  }
  async function check() {
    if (stopped || active || page.hidden) return
    const controller = active = new AbortController()
    try { await compare(controller) } catch (error) {
      // Anything but a refusal is retried on the next check without disturbing the person.
      if (!stopped && [403, 404].includes((error as { status?: number }).status || 0)) denied()
    } finally { active = undefined }
  }

  const timer = setInterval(check, revisionPollMs)
  host.addEventListener('online', check)
  host.addEventListener('pageshow', check)
  page.addEventListener('visibilitychange', check)
  // Stopping also discards the response of a request that was already sent.
  return function stop() {
    stopped = true
    active?.abort()
    clearInterval(timer)
    host.removeEventListener('online', check)
    host.removeEventListener('pageshow', check)
    page.removeEventListener('visibilitychange', check)
  }
}

// Administrators receive the email of accounts without a public name; it is never shown here.
export const publicAuthor = (author: string | null | undefined) => author && !/^\S+@\S+$/.test(author) ? author : null

// The YAML being typed may not parse yet, so its author IDs are removed without rewriting the text.
export const withoutAuthorLines = (yaml: string) =>
  yaml.replace(/^[ \t]+author:[ \t]*["']?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}["']?[ \t]*(?:\r?\n|$)/gim, '')

export const revisionLabels = {
  es: {
    available: 'Nueva versión v{revision}', by: 'Nueva versión v{revision} de {author}', sync: 'Sincronizar',
    updated: 'Tablero actualizado a v{revision}', denied: 'Sin acceso al proyecto', download: 'Descargar mi copia',
    deniedHint: 'Ya no tienes acceso a este proyecto. Tus cambios siguen aquí: descárgalos antes de salir.',
    draftFirst: 'Recupera o descarta primero los cambios pendientes de este navegador.',
    changed: 'El tablero cambió durante la descarga. No se descartó nada; vuelve a intentarlo.',
  },
  en: {
    available: 'New version v{revision}', by: 'New version v{revision} by {author}', sync: 'Sync',
    updated: 'Board updated to v{revision}', denied: 'No access to the project', download: 'Download my copy',
    deniedHint: 'You no longer have access to this project. Your changes are still here: download them before leaving.',
    draftFirst: 'Recover or discard the pending changes in this browser first.',
    changed: 'The board changed during the download. Nothing was discarded; try again.',
  },
}
export function revisionText(remote: RemoteRevision, language: 'es' | 'en') {
  const author = publicAuthor(remote.author), text = revisionLabels[language]
  return (author ? text.by : text.available).replace('{revision}', String(remote.revision)).replace('{author}', () => author || '')
}
