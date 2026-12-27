// Run with the local web container. Two fictional sessions share one synthetic project; no API data is used.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const YAML = require('yaml')
const fs = require('node:fs')

const base = process.env.BASE_URL || 'http://localhost:8088'
const photo = 'data:image/png;base64,' + fs.readFileSync(require.resolve('../public/favicon-32x32.png')).toString('base64')
const ana = { id: '11111111-1111-4111-8111-111111111111', role: 'dev', language: 'es', theme: 'light', email: 'ana@example.invalid', display_name: 'Ana Ficticia con un nombre público bastante largo' }
const ben = { id: '22222222-2222-4222-8222-222222222222', role: 'dev', language: 'en', theme: 'dark', email: 'ben@example.invalid', display_name: null }
const people = { [ana.id]: { name: ana.display_name, avatar: photo, tag: 'A1B2C' }, [ben.id]: { name: null, avatar: null, tag: '3F2AB' } }
const project = { id: 'f6a5b219-2bab-4620-88ad-9a66c3cf0d82', name: 'Demo', revision: 1, visibility: 'private',
  permissions: { canEdit: true, role: 'owner' }, yaml: YAML.stringify({ name: 'Demo', nodes: [], edges: [] }) }
const nodes = () => YAML.parse(project.yaml).nodes

// Same outcome as the server: existing texts keep their author and new ones belong to the session.
function save(user, yaml) {
  const known = new Map(nodes().map(node => [node.id, node.annotation?.author])), doc = YAML.parse(yaml), authors = {}
  for (const { id, annotation } of doc.nodes) if (annotation?.kind === 'text') authors[id] = annotation.author = known.get(id) || user.id
  project.yaml = YAML.stringify(doc)
  return { revision: ++project.revision, annotation_authors: authors, text_authors: people }
}
async function session(browser, user) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  page.setDefaultTimeout(5000)
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname.slice(4), detail = '/projects/' + project.id
    if (path.endsWith('.png')) return route.fulfill({ path: require.resolve('../public/sugar-preview-v1.png') })
    if (route.request().method() === 'PUT' && path === detail) return route.fulfill({ json: save(user, route.request().postDataJSON().yaml) })
    // The server never sends authors outside the team.
    const anonymous = { ...project, yaml: YAML.stringify({ ...YAML.parse(project.yaml), nodes: nodes().map(({ annotation: { author, ...annotation }, ...node }) => ({ ...node, annotation })) }) }
    const routes = { '/me': user, '/me/avatar': { avatar: people[user.id].avatar }, '/projects/browse': { items: [project], nextCursor: null },
      [detail]: { ...project, text_authors: people }, ['/public' + detail]: anonymous, [detail + '/sync']: [] }
    return route.fulfill({ json: routes[path] || { items: [], nextCursor: null } })
  })
  // The editor restores the open project from history.state on reload; start from the project list.
  const open = async () => { await page.evaluate(() => history.replaceState(null, '')).catch(() => {}); await page.goto(base); await page.locator('.project-card .project-thumbnail').first().click(); await page.locator('.annotation-tools').waitFor() }
  const store = async () => { await page.locator('.canvas').press('Control+s'); await page.locator('.save-cloud[data-state="projectSaved"]').waitFor() }
  return { page, open, store }
}

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/usr/bin/google-chrome' })
  try {
    const first = await session(browser, ana), second = await session(browser, ben)
    // Ana adds one text and shows her signature.
    await first.open()
    await first.page.locator('.annotation-tools button').first().click()
    await first.page.locator('#annotation-content').fill('Revisar la alimentación de VCC antes de conectar el GPIO')
    assert.equal(await first.page.locator('.note-author').count(), 0)
    await first.page.getByLabel('Mostrar autor').check()
    await first.page.locator('.note-author').waitFor()
    await first.store()
    assert.equal(nodes().length, 1)

    // Ben sees photo, name and text together, then edits. The author stays.
    await second.open()
    const box = second.page.locator('.board-annotation')
    assert.equal(await box.count(), 1)
    assert.equal(await box.locator('.note-author').textContent(), ana.display_name)
    assert.equal(await box.locator('.note-author img').evaluate(image => image.complete && image.naturalWidth > 0), true)
    await box.click()
    await second.page.locator('#annotation-content').fill('Check VCC')
    await second.page.locator('.annotation-fields input[type=number]').last().fill('150')
    await second.page.locator('.annotation-fields input[type=number]').last().press('Tab')
    await second.page.locator('.annotation-tools button').first().click()
    await second.page.getByLabel('Show author').check()
    await second.store()
    assert.deepEqual(nodes().map(node => node.annotation.author), [ana.id, ben.id])
    assert.equal(nodes()[0].annotation.text, 'Check VCC'); assert.equal(nodes()[0].annotation.height, 150)
    assert.ok((await second.page.locator('.note-author').allTextContents()).includes('Collaborator 3F2AB'))

    // A duplicate is Ben's. Undo, redo, hide and reload keep one consistent signature each.
    await box.first().click()
    await second.page.keyboard.press('Control+d')
    await box.nth(2).waitFor()
    await second.page.keyboard.press('Control+z'); await box.nth(2).waitFor({ state: 'detached' })
    await second.page.keyboard.press('Control+Shift+z'); await box.nth(2).waitFor()
    await second.store()
    assert.equal(nodes()[2].annotation.author, ben.id)
    await box.nth(2).click()
    await second.page.getByLabel('Show author').uncheck()
    await second.store()
    await second.open()
    assert.equal(await second.page.locator('.note-author').count(), 2)

    // Exported pictures keep the text without the author.
    await second.page.locator('.board-exports summary').click()
    const download = second.page.waitForEvent('download')
    await second.page.locator('.board-exports button').filter({ hasText: /SVG/i }).click()
    const svg = fs.readFileSync(await (await download).path(), 'utf8')
    assert.match(svg, /Check VCC/); assert.doesNotMatch(svg, /Ana Ficticia|class="[^"]*note-author/)

    // Every size, language and theme: the row stays inside the box and above the text.
    for (const { page, open } of [first, second]) for (const [width, height] of [[1440, 900], [820, 1180], [390, 844]]) {
      await page.setViewportSize({ width, height }); await open()
      const layout = await page.locator('.board-annotation.signed').evaluateAll(boxes => boxes.map(item => {
        const [outer, author, message] = [item, item.querySelector('.note-author'), item.querySelector('.note-text')].map(node => node.getBoundingClientRect())
        return author.right <= outer.right + 1 && author.bottom <= message.top + 1 && message.bottom <= outer.bottom + 1
      }))
      assert.deepEqual(layout, [true, true], `${width}px`)
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/authors-${width}-${page === first.page ? 'es-light' : 'en-dark'}.png` })
    }
    for (const path of ['/?public=', '/embed/public/']) {
      await first.page.goto(base + path + project.id)
      await first.page.locator('.note-text').first().waitFor()
      assert.equal(await first.page.locator('.note-text').first().textContent(), 'Check VCC')
      assert.equal(await first.page.locator('.note-author').count(), 0)
    }
    console.log('Text authors OK')
  } finally {
    await browser.close()
  }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
