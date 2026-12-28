import sharp from 'sharp'
import { asyncRoute, error, noStore } from '../shared/http.js'
import { imageBytes } from '../images.js'
import { normalizeImage } from '../images/normalization.js'

// Only a small square thumbnail is kept: the uploaded original is never stored.
export const avatarSide = 96
export const avatarCharacters = 40_000
const prefix = 'data:image/webp;base64,'

export async function initAvatarDb(q) {
  await q(`CREATE TABLE IF NOT EXISTS user_avatars(
    user_id uuid PRIMARY KEY REFERENCES users(id),
    image text NOT NULL CHECK(image LIKE '${prefix}%' AND octet_length(image)<=${avatarCharacters}),
    updated_at timestamptz NOT NULL DEFAULT now())`)
}

export async function avatarThumbnail(mime, data) {
  // Reuses the gallery checks (format, size, dimensions, animation) and re-encoding, which drops metadata.
  const bytes = await normalizeImage(mime, imageBytes(mime, data))
  const image = await sharp(bytes).resize(avatarSide, avatarSide, { fit: 'cover' }).webp({ quality: 82 }).toBuffer()
  return prefix + image.toString('base64')
}

// Every operation acts on the session account; no route accepts another account ID.
export function registerAvatarRoutes(app, { q, transaction }) {
  const path = '/api/me/avatar'
  app.get(path, noStore, asyncRoute(async (req, res) => {
    const row = (await q('SELECT image FROM user_avatars WHERE user_id=$1', [req.user.id])).rows[0]
    res.json({ avatar: row?.image ?? null, display_name: req.user.display_name })
  }))
  app.put(path, noStore, asyncRoute(async (req, res) => {
    const avatar = await avatarThumbnail(req.body?.mime, req.body?.data)
    await transaction(async tx => {
      // The account lock serializes with closure, which must not leave a photo behind.
      if (!(await tx('UPDATE users SET profile_photo_set=true WHERE id=$1 AND active RETURNING id', [req.user.id])).rowCount) error(401, 'Sesión inválida o caducada. Vuelve a entrar.')
      await tx(`INSERT INTO user_avatars(user_id,image) VALUES($1,$2)
        ON CONFLICT(user_id) DO UPDATE SET image=excluded.image,updated_at=now()`, [req.user.id, avatar])
    })
    res.json({ avatar })
  }))
  app.delete(path, noStore, asyncRoute(async (req, res) => {
    await transaction(async tx => {
      await tx('UPDATE users SET profile_photo_set=true WHERE id=$1', [req.user.id])
      await tx('DELETE FROM user_avatars WHERE user_id=$1', [req.user.id])
    })
    res.json({ avatar: null })
  }))
}
