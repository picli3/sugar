// Run with the local web container. All API responses use a synthetic project.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const YAML = require('yaml')

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/usr/bin/google-chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(5000)
    const doc = { name: 'Demo', nodes: [], edges: [] }
    const project = { id: 'f6a5b219-2bab-4620-88ad-9a66c3cf0d82', name: doc.name, revision: 1,
      visibility: 'private', permissions: { canEdit: true, role: 'owner' }, yaml: YAML.stringify(doc) }
    const base = process.env.BASE_URL || 'http://localhost:8088'
    const image = { id: project.id, name: 'Pulse.png', url: '/api/images/' + project.id + '/content' }
    const routes = {
      '/images/browse': { items: [image], nextCursor: null }, '/images': image,
      '/me': { role: 'dev', id: '22ff1d19-878b-42da-bd27-ac4caaee99bb', language: 'es', theme: 'light', email: 'demo@example.invalid' },
      '/projects/browse': { items: [project], nextCursor: null },
      ['/projects/' + project.id]: project,
      ['/public/projects/' + project.id]: project,
      ['/projects/' + project.id + '/sync']: [],
    }
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname.slice(4)
      if (path === '/projects/' + project.id + '/preview/' + project.revision + '.png') {
        return route.fulfill({ path: require.resolve('../public/sugar-preview-v1.png') })
      }
      if ('/api' + path === image.url) return route.fulfill({ path: require.resolve('../public/sugar-mark.png') })
      if (route.request().method() === 'PUT') {
        project.yaml = route.request().postDataJSON().yaml
        return route.fulfill({ json: { revision: ++project.revision } })
      }
      return route.fulfill({ json: routes[path] || { items: [], nextCursor: null } })
    })
    await page.goto(base)
    const thumbnail = page.locator('.project-card .project-thumbnail img')
    await thumbnail.waitFor()
    await thumbnail.evaluate(img => img.decode())
    await thumbnail.click()
    await page.getByRole('button', { name: 'Agregar texto', exact: true }).click()
    await page.locator('#annotation-content').fill('SCL\n400 kHz')
    const toolbar = page.locator('.format-panel')
    const clickFormat = name => toolbar.getByRole('button', { name, exact: true }).click()
    await toolbar.locator('select').selectOption('600')
    await clickFormat('Negrita')
    await clickFormat('Negrita')
    assert.equal(await toolbar.locator('select').inputValue(), '600')
    await clickFormat('Negrita')
    await clickFormat('Cursiva')
    await clickFormat('Centro')
    await clickFormat('Aumentar tamaño del texto')
    const font = page.locator('.annotation-fields input[type=number]').first()
    assert.equal(await font.inputValue(), '23')
    await clickFormat('Reducir tamaño del texto')
    assert.equal(await font.inputValue(), '22')
    await font.fill('28')
    await font.press('Tab')
    const box = page.locator('.board-annotation.active')
    const grip = page.locator('.resize-grip')
    async function drag(target, dx, dy) {
      await target.waitFor()
      const rect = await target.boundingBox()
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 10 })
      await page.mouse.up()
      await page.waitForTimeout(100)
    }
    await page.waitForTimeout(150)
    await drag(grip, 55, 25)
    assert.ok((await box.boundingBox()).width > 245)
    const x = (await box.boundingBox()).x
    await drag(box, -155, -145)
    assert.ok((await box.boundingBox()).x < x - 100)
    await page.getByRole('button', { name: 'Agregar imagen', exact: true }).click()
    await page.locator('.pictures button').first().click()
    await box.locator('img').waitFor()
    const width = (await box.boundingBox()).width
    await drag(grip, 30, 30)
    assert.ok((await box.boundingBox()).width > width)
    await drag(box, 60, 30)
    await page.keyboard.press('Control+d')
    await page.locator('.board-annotation img').nth(1).waitFor()
    await page.keyboard.press('Control+z')
    await page.locator('.board-annotation img').nth(1).waitFor({ state: 'detached' })
    await page.keyboard.press('Control+s')
    await page.locator('.save-cloud[data-state="projectSaved"]').waitFor()
    const [note, img] = YAML.parse(project.yaml).nodes
    assert.equal(note.annotation.fontSize, 28)
    assert.equal(note.annotation.fontWeight, 700)
    assert.equal(note.annotation.italic, true)
    assert.equal(note.annotation.align, 'center')
    assert.equal(img.block.image, image.url)
    await page.locator('.board-exports summary').click()
    const download = page.waitForEvent('download')
    await page.locator('.board-exports button').filter({ hasText: /SVG/i }).click()
    const svg = require('node:fs').readFileSync(await (await download).path(), 'utf8')
    assert.match(svg, /400 kHz/)
    assert.match(svg, /board-annotation/)
    assert.doesNotMatch(svg, /resize-grip/)
    await page.reload()
    await page.locator('.board-annotation img').waitFor()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('.annotation-tools button').last().click()
    await page.locator('dialog[open] input[type=file]').setInputFiles(require.resolve('../public/sugar-mark.png'))
    await page.locator('.board-annotation img').nth(1).waitFor()
    for (const path of ['/?public=', '/embed/public/']) {
      await page.goto(base + path + project.id)
      await page.locator('.board-annotation img').waitFor()
      assert.equal(await page.locator('.note-text').textContent(), 'SCL\n400 kHz')
      assert.equal(await grip.count(), 0)
    }
    console.log('Board annotations OK')
  } finally {
    await browser.close()
  }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
