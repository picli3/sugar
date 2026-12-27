import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import sharp from 'sharp'
import { avatarCharacters, avatarSide, avatarThumbnail } from './avatar.js'

const photo = (width = 640, height = 400) => sharp({ create: { width, height, channels: 3, background: '#2080e0' } })
const decode = image => Buffer.from(image.split(',')[1], 'base64')

test('photos become a small square thumbnail without source metadata', async () => {
  for (const format of ['png', 'jpeg', 'webp']) {
    const source = await photo().withExif({ IFD0: { Artist: 'Synthetic author' } }).toFormat(format).toBuffer()
    const image = await avatarThumbnail('image/' + format, source.toString('base64'))
    assert.match(image, /^data:image\/webp;base64,/)
    const metadata = await sharp(decode(image)).metadata()
    assert.equal(metadata.width, avatarSide); assert.equal(metadata.height, avatarSide)
    for (const field of ['exif', 'xmp', 'icc', 'iptc']) assert.equal(metadata[field], undefined)
    assert.equal(decode(image).includes('Synthetic author'), false)
  }
})

test('the noisiest photo still fits the stored limit', async () => {
  const noise = await sharp(crypto.randomBytes(300 * 300 * 3), { raw: { width: 300, height: 300, channels: 3 } }).png().toBuffer()
  assert.ok((await avatarThumbnail('image/png', noise.toString('base64'))).length <= avatarCharacters)
})

test('invalid files are rejected', async () => {
  const png = await photo().png().toBuffer()
  for (const [mime, data] of [
    ['image/png', 'not base64'], [undefined, undefined], ['image/svg+xml', Buffer.from('<svg/>').toString('base64')],
    ['image/jpeg', png.toString('base64')], ['image/png', png.subarray(0, 60).toString('base64')],
    ['image/png', Buffer.alloc(1_000_001).toString('base64')],
  ]) await assert.rejects(avatarThumbnail(mime, data), { status: 400 })
  await assert.rejects(avatarThumbnail('image/png', (await photo(4097, 2).png().toBuffer()).toString('base64')), { status: 413 })
})
