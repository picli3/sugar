import { createHmac, timingSafeEqual } from 'node:crypto'
import { requireProjectAccess } from '../auth/policies.js'
import { error } from '../shared/http.js'
import { parseYaml, validateProject } from '../model.js'
import { renderDiagram, escapeMarkup } from './preview-renderer.js'

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const token = /^[A-Za-z0-9_-]{43}$/
const unavailable = () => error(404, 'Vista previa no disponible / Preview unavailable')
// A copied thumbnail URL must never confer access to the project itself.
const imageKey = (share, id, revision) => createHmac('sha256', share)
  .update(`sugar:project-preview:${id}:${revision}`).digest('base64url')

export function createProjectPreview(projects, images, origin, render = renderDiagram) {
  const cache = new Map(), pending = new Map()
  const fallback = '<title>Sugar</title><meta name="robots" content="noindex,nofollow">'

  async function metadata({ share, public: id }) {
    const shared = typeof share === 'string' && token.test(share)
    if (!shared && (share !== undefined || typeof id !== 'string' || !uuid.test(id))) return fallback
    const project = shared ? await projects.shared(share) : await projects.public(id)
    if (!project) return fallback
    const { name, revision } = project
    const link = origin + '/?' + (shared ? 'share=' + share : 'public=' + project.id)
    const path = `${origin}/api/project-preview/${project.id}/${revision}.png`
    const image = shared ? path + '?access=' + imageKey(share, project.id, revision) : path
    const title = escapeMarkup(name) + ' | Sugar'
    // Most projects have no description. Avoid parsing the entire board just to build its HTML head.
    const summary = project.yaml.includes('description') ? parseYaml(project.yaml).description : null
    const description = typeof summary === 'string' && summary.trim()
      ? escapeMarkup(summary.trim().slice(0, 300))
      : 'Explora los componentes y las conexiones de este diagrama de hardware en Sugar.'
    return `<title>${title}</title>
      ${shared ? '<meta name="robots" content="noindex,nofollow">' : ''}
      <meta name="description" content="${description}">
      <meta property="og:type" content="website">
      <meta property="og:site_name" content="Sugar">
      <meta property="og:url" content="${escapeMarkup(link)}">
      <meta property="og:title" content="${title}">
      <meta property="og:description" content="${description}">
      <meta property="og:image" content="${escapeMarkup(image)}">
      <meta property="og:image:type" content="image/png">
      <meta property="og:image:width" content="1200">
      <meta property="og:image:height" content="630">
      <meta property="og:image:alt" content="Diagrama de ${escapeMarkup(name)}">
      <meta name="twitter:card" content="summary_large_image">
      <meta name="twitter:image" content="${escapeMarkup(image)}">`
  }

  async function image(id, revision, access) {
    const shared = access !== undefined
    if (!uuid.test(id) || !/^[1-9]\d{0,9}$/.test(revision) ||
        (shared && (typeof access !== 'string' || !token.test(access)))) unavailable()
    async function authorize() {
      const row = await projects.previewAccess(id, shared)
      if (!row || String(row.revision) !== revision) unavailable()
      if (shared && !timingSafeEqual(Buffer.from(access), Buffer.from(imageKey(row.share_token, id, revision)))) unavailable()
      return shared ? row.share_token : null
    }
    const share = await authorize()
    const key = id + ':' + revision + ':' + (access || 'public')
    return cached(key, async () => {
      const project = share ? await projects.shared(share) : await projects.public(id)
      if (!project || project.id !== id || String(project.revision) !== revision) unavailable()
      const png = await render(validateProject(project.yaml), imageId =>
        share ? images.shared(imageId, share) : images.content(imageId, null))
      await authorize()
      return png
    })
  }

  async function card(id, revision, user) {
    if (!user || !uuid.test(id) || !/^[1-9]\d{0,9}$/.test(revision)) unavailable()
    async function authorize() {
      const row = requireProjectAccess(await projects.access(id, user.id), user)
      if (String(row.revision) !== revision) unavailable()
    }
    await authorize()
    // Gallery permissions can differ between viewers. Never serve these bytes on a public URL.
    const key = `card:${user.id}:${user.role}:${id}:${revision}`
    return cached(key, async () => {
      const project = requireProjectAccess(await projects.find(id, user.id), user)
      if (String(project.revision) !== revision) unavailable()
      const png = await render(validateProject(project.yaml), imageId => images.content(imageId, user))
      await authorize()
      return png
    })
  }

  async function cached(key, generate) {
    const hit = cache.get(key)
    if (hit && hit.until > Date.now()) return hit.png
    if (pending.has(key)) return pending.get(key)
    if (pending.size >= 2) error(429, 'Generando miniaturas / Rendering thumbnails')

    const job = generate().then(png => {
      // A small, process-local cache keeps private diagrams off disk. Evict oldest first.
      cache.delete(key)
      if (cache.size >= 24) cache.delete(cache.keys().next().value)
      cache.set(key, { png, until: Date.now() + 30 * 60 * 1000 })
      return png
    }).finally(() => pending.delete(key))
    pending.set(key, job)
    return job
  }
  return { metadata, image, card }
}
