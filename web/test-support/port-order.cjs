// Run with the local web container. All API responses use a synthetic project.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const YAML = require('yaml')

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/usr/bin/google-chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(5000)
    const nodes = ['source', 'target'].map((id, index) => ({
      id, position: { x: index * 400, y: 0 },
      block: { name: index ? 'ESP32-C3' : 'Sensor', function: 'Demo', model: 'Demo',
        properties: { I2C: '0x40', Vmax: '3.6 V', Clock: '400 kHz', notes: 'Demo' },
        ports: ['GPIO', 'ADC'].map(label => ({
          id: label.toLowerCase(), label, protocol: label === 'ADC' ? 'ANALOG' : 'GPIO',
          direction: index ? 'in' : 'out',
        })) },
    }))
    nodes[0].block.ports.splice(1, 0, { id: 'sda', label: 'SDA', protocol: 'I2C', direction: 'bidirectional' })
    const edge = { id: 'existing', source: 'source', target: 'target', sourcePort: 'gpio', targetPort: 'gpio' }
    const doc = { name: 'Demo', nodes, edges: [edge] }
    const project = { id: 'f6a5b219-2bab-4620-88ad-9a66c3cf0d82', name: doc.name, revision: 1,
      visibility: 'private', permissions: { canEdit: true, role: 'owner' }, yaml: YAML.stringify(doc) }
    const routes = {
      '/me': { role: 'dev', id: '22ff1d19-878b-42da-bd27-ac4caaee99bb', language: 'es', theme: 'light', email: 'demo@example.invalid' },
      '/projects/browse': { items: [project], nextCursor: null },
      ['/projects/' + project.id]: project,
      ['/public/projects/' + project.id]: project,
      ['/projects/' + project.id + '/sync']: [],
    }
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname.slice(4)
      if (route.request().method() === 'PUT') {
        project.yaml = route.request().postDataJSON().yaml
        return route.fulfill({ json: { revision: ++project.revision } })
      }
      return route.fulfill({ json: routes[path] || { items: [], nextCursor: null } })
    })
    await page.goto('http://localhost:8088')
    await page.locator('.project-card h2 button').first().click()
    const wire = page.locator('.vue-flow__edge[data-id="existing"] .vue-flow__edge-path')
    const handle = (side, id) => page.locator(`.vue-flow__handle.${side}[data-handleid="${id}"]`)
    async function checkWire(pathElement = wire, portId = 'gpio') {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      for (const side of ['source', 'target']) {
        // Read both coordinates in one frame, even while fitView adjusts zoom after reload.
        const offset = await pathElement.evaluate((path, [side, portId]) => {
          const point = path.getPointAtLength(side === 'source' ? 0 : path.getTotalLength())
          const box = document.querySelector(`.vue-flow__handle.${side}[data-handleid="${portId}"]`).getBoundingClientRect()
          return point.matrixTransform(path.getScreenCTM()).y - (box.y + box.height / 2)
        }, [side, portId])
        assert.ok(Math.abs(offset) < 1, side + ' ' + portId + ' wire offset: ' + offset)
      }
    }
    async function checkPortLayout() {
      const layouts = await page.locator('.node-port').evaluateAll(rows => rows.map(row => {
        const bounds = row.getBoundingClientRect()
        const label = row.querySelector('span').getBoundingClientRect()
        const protocols = [...row.querySelectorAll('em')].map(el => {
          const range = document.createRange()
          range.selectNodeContents(el)
          const text = range.getBoundingClientRect()
          return [el.textContent, text.right <= label.left ? 'left' : text.left >= label.right ? 'right' : 'overlap']
        })
        return { centered: Math.abs(label.left + label.right - bounds.left - bounds.right) < 1,
          aligned: getComputedStyle(row.querySelector('span')).textAlign === 'center', protocols }
      }))
      const expected = nodes.flatMap(n => n.block.ports.map(p => ({
        centered: true, aligned: true,
        protocols: (p.direction === 'bidirectional' ? ['left', 'right'] : [p.direction === 'in' ? 'left' : 'right']).map(side => [p.protocol, side]),
      })))
      assert.deepEqual(layouts, expected)
    }
    await wire.waitFor({ state: 'attached' })
    await checkWire()
    await checkPortLayout()
    await page.keyboard.press('y')
    for (const node of nodes) node.block.ports.reverse()
    await page.locator('.yaml-content textarea').fill(YAML.stringify(doc))
    await page.getByRole('button', { name: 'Aplicar YAML' }).click()
    const waitFirstPort = label => page.waitForFunction(expected => {
      const blocks = document.querySelectorAll('.hardware-node')
      return blocks.length === 2 && [...blocks].every(el => el.querySelector('.node-port span')?.textContent === expected)
    }, label)
    await waitFirstPort('ADC')
    await checkWire()
    await page.keyboard.press('Control+z')
    await waitFirstPort('GPIO')
    await checkWire()
    await page.keyboard.press('Control+Shift+z')
    await waitFirstPort('ADC')
    await checkWire()
    const request = page.waitForRequest('**/api/validate')
    await handle('source', 'adc').dragTo(handle('target', 'adc'))
    const added = YAML.parse((await request).postDataJSON().yaml).edges.at(-1)
    assert.equal(added.sourcePort, 'adc')
    assert.equal(added.targetPort, 'adc')
    const newWire = page.locator('.vue-flow__edge:not([data-id="existing"]) .vue-flow__edge-path')
    await newWire.waitFor({ state: 'attached' })
    await checkWire(newWire, 'adc')
    const save = page.waitForRequest(req => req.method() === 'PUT' && req.url().endsWith('/projects/' + project.id))
    await page.keyboard.press('Control+s')
    const saved = YAML.parse((await save).postDataJSON().yaml)
    assert.deepEqual(saved.edges.map(e => [e.sourcePort, e.targetPort]), [['gpio', 'gpio'], ['adc', 'adc']])
    await page.locator('[data-state="projectSaved"]').first().waitFor()
    await page.locator('.vue-flow__node[data-id="source"] .node-header').click()
    const properties = page.locator('.node-model + .node-properties')
    const box = key => page.getByRole('checkbox', { name: 'Mostrar ' + key + ' en el bloque' })
    assert.equal(await properties.count(), 0)
    await box('I2C').check()
    await box('Vmax').check()
    await box('Clock').check()
    await box('Vmax').uncheck()
    assert.deepEqual(await properties.locator('dd').allTextContents(), ['0x40', '400 kHz'])
    assert.equal(await properties.count(), 1)
    await checkWire()
    await checkWire(newWire, 'adc')
    const update = page.waitForRequest(req => req.method() === 'PUT')
    await page.keyboard.press('Control+s')
    const result = YAML.parse((await update).postDataJSON().yaml)
    assert.deepEqual(result.nodes[0].visibleProperties, ['I2C', 'Clock'])
    assert.equal(result.nodes[1].visibleProperties, undefined)
    await page.locator('.save-cloud[data-state="projectSaved"]').waitFor()
    await page.reload()
    await properties.waitFor()
    await checkWire()
    for (const path of ['/?public=', '/embed/public/']) {
      await page.goto('http://localhost:8088' + path + project.id)
      await properties.waitFor()
      await checkPortLayout()
      assert.deepEqual(await properties.locator('dd').allTextContents(), ['0x40', '400 kHz'])
    }
    console.log('Reordered ports, visible properties, project reload and shared views OK')
  } finally {
    await browser.close()
  }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
