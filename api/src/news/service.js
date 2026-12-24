import crypto from 'node:crypto'
import { error } from '../shared/http.js'
import { topics } from './preferences.js'
import { imageBytes } from '../images.js'
import { normalizeImage } from '../images/normalization.js'

export function pageNumber(value = 0) {
  const page = Number(value)
  if (!Number.isInteger(page) || page < 0 || page > 100000) error(400, 'Invalid page')
  return page
}
export function pageResult(rows) {
  return { items: rows.slice(0, 20), more: rows.length > 20 }
}
export function postId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value)) error(400, 'Invalid ID')
  return value
}
export function found(item) {
  if (!item) error(404, 'Novedad no disponible / Post unavailable')
  return item
}
export async function validateContent(input, published, previousImage) {
  const invalid = () => error(400, 'Revisa los campos de la novedad / Check the post fields')
  if (!topics.includes(input?.topic) || !['es', 'en'].includes(input.language)) invalid()
  const content = { topic: input.topic, language: input.language }
  for (const [field, max] of Object.entries({ title: 140, summary: 400, body: 20000, link: 1500, alt: 200 })) {
    const value = input[field] ?? ''
    if (typeof value !== 'string' || value.length > max || value.includes('\0') || (field !== 'body' && /[\r\n]/.test(value))) invalid()
    content[field] = value.trim()
  }
  if (!content.title || (published && (!content.summary || !content.body))) invalid()
  if (content.link) {
    if (!URL.canParse(content.link)) invalid()
    const url = new URL(content.link)
    if (url.protocol !== 'https:' || url.username || url.password) invalid()
    content.link = url.href
  }
  if (input.image) {
    const match = typeof input.image === 'string' && /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(input.image)
    if (!match || !content.alt) invalid()
    if (input.image === previousImage) content.image = previousImage
    else {
      const bytes = await normalizeImage(match[1], imageBytes(match[1], match[2]))
      content.image = 'data:' + match[1] + ';base64,' + bytes.toString('base64')
    }
  }
  return content
}

export function newsService(repo) {
  return {
    async list(page) { return pageResult(await repo.manage(pageNumber(page))) },
    async detail(id) { return found(await repo.find(postId(id), true)) },
    async save(user, id, input) {
      const previous = id ? found(await repo.find(postId(id), true)) : null
      const state = input?.state
      const allowed = !previous ? ['draft'] : previous.state === 'published' ? ['published','withdrawn'] : ['draft','published']
      if (!allowed.includes(state) || (previous && previous.version !== input.version)) error(409, 'Recarga la novedad / Reload post')
      const content = state === 'withdrawn' ? previous.content : await validateContent(input.content, state === 'published', previous?.content.image)
      const saved = await repo.save(user.id, id || crypto.randomUUID(), previous?.version || 0, state, content, previous?.state)
      if (!saved) error(409, 'Recarga la novedad / Reload post')
      return { ...saved, content }
    },
  }
}
