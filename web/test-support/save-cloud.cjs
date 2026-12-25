// Run against the local web container. All project data and server responses are synthetic.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const YAML = require('yaml')

async function check(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 840 } })
  page.setDefaultTimeout(4000)
  const block = { name: 'Sensor', function: 'Demo', ports: [{ id: 'adc', label: 'ADC', protocol: 'ANALOG', direction: 'in' }] }
  const name = width === 1440 ? 'Demo' : 'Sensor magnético ESP32-C3 con un nombre de proyecto largo'
  const yaml = YAML.stringify({ name, nodes: [{ id: 'adc', position: { x: 0, y: 0 }, block }], edges: [] })
  const project = { id: 'f6a5b219-2bab-4620-88ad-9a66c3cf0d82', name, revision: 1, yaml,
    visibility: 'private', permissions: { canEdit: true, role: 'owner' } }
  const routes = {
    '/me': { role: 'dev', id: '22ff1d19-878b-42da-bd27-ac4caaee99bb', language: 'es', theme: width === 390 ? 'dark' : 'light', email: 'demo@example.invalid' },
    '/projects/browse': { items: [project], nextCursor: null },
    ['/projects/' + project.id]: project,
    ['/projects/' + project.id + '/sync']: [],
  }
  let release, status = 200
  const pending = new Promise(resolve => { release = resolve })
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname.slice(4)
    if (route.request().method() === 'PUT') {
      await pending
      return route.fulfill({ status, json: status === 200 ? { revision: 2 } : { error: 'test' } })
    }
    return route.fulfill({ json: routes[path] || { items: [], nextCursor: null } })
  })
  const key = k => page.keyboard.press(k)
  const state = name => page.locator('.save-cloud[data-state="' + name + '"]').waitFor()
  const cloud = page.locator('.save-cloud')
  await page.goto('http://localhost:8088')
  await page.locator('.project-card h2 button').first().click()
  await page.locator('.vue-flow__node').waitFor()
  await state('projectSaved')
  const box = await cloud.boundingBox()
  const title = await page.locator('.project-identity .breadcrumb strong').boundingBox()
  assert.ok(title.width > 0 && Math.abs(title.x + title.width - box.x) < 1)
  assert.ok(box.width >= 44 && box.height >= 44 && box.x + box.width <= width)
  assert.ok(await cloud.evaluate(el => {
    const style = getComputedStyle(el)
    return style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.borderWidth === '0px'
  }))
  await key('Control+a')
  await key('ArrowRight')
  await state('savePending')
  await key('Control+z')
  await state('projectSaved')
  await key('Control+Shift+z')
  await state('savePending')
  if (width === 1440) await key('y')
  await cloud.click()
  const form = page.locator('.board-save form')
  const menu = await form.boundingBox()
  assert.ok(menu.x >= 0 && menu.x + menu.width <= width)
  await form.locator('button').click()
  await state('savingProject')
  if (width === 1440) {
    // A new edit while a save is in flight must not be acknowledged by that request.
    const editor = page.locator('.yaml-content textarea')
    const updated = (await editor.inputValue()).replace('name: Demo', 'name: Updated')
    await editor.fill(updated)
    release()
    await state('unappliedYaml')
    assert.equal(await editor.inputValue(), updated)
    await page.getByRole('button', { name: 'Aplicar YAML' }).click()
    await state('savePending')
    await key('Control+s')
  } else release()
  await state('projectSaved')
  await key('Control+a')
  await key('ArrowRight')
  await state('savePending')
  status = 500
  await key('Control+s')
  await state('saveFailed')
  status = 409
  await key('Control+s')
  await state('revisionConflict')
  await page.close()
  console.log('Cloud save states OK', width)
}

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/usr/bin/google-chrome' })
  try {
    for (const width of [1440, 768, 390, 320]) await check(browser, width)
  } finally {
    await browser.close()
  }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
