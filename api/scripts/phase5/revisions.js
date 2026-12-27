import { createHash } from 'node:crypto'
import { deepStrictEqual } from 'node:assert'
import YAML from 'yaml'
import { normalizeColorLiterals, validateBlock } from '../../src/model.js'

export function revision(row, rule) {
  if (row.id !== rule.id || row.owner_id !== null || row.latest_version !== rule.version ||
      createHash('sha256').update(row.yaml).digest('hex') !== rule.sha256) {
    throw Error(`Revisar identidad, ámbito y versión de ${rule.model}`)
  }
  const block = validateBlock(row.yaml)
  if (block.model !== rule.model) throw Error('Modelo distinto')
  const doc = YAML.parseDocument(normalizeColorLiterals(row.yaml))
  for (const [id, changes] of Object.entries(rule.ports)) {
    const index = block.ports.findIndex(p => p.id === id)
    if (index < 0) {
      if (changes.protocol !== 'POWER' || changes.direction !== 'in') throw Error(`Falta ${id}`)
      block.ports.push({ id, ...changes })
      doc.addIn(['ports'], { id, ...changes })
      continue
    }
    const port = block.ports[index]
    if (changes.logicVoltageFrom) {
      delete port.logicVoltage
      doc.deleteIn(['ports', index, 'logicVoltage'])
    }
    for (const [key, value] of Object.entries(changes)) {
      port[key] = value
      doc.setIn(['ports', index, key], value)
    }
  }
  for (const [key, value] of Object.entries(rule.properties || {})) {
    block.properties[key] = value
    doc.setIn(['properties', key], value)
  }
  const yaml = doc.toString({ lineWidth: 0 })
  deepStrictEqual(validateBlock(yaml), block)
  return yaml
}

// Use the ordinary service with a single transaction shared by all repositories.
export async function applyRevisions(blocks, user, rules) {
  const pending = []
  for (const rule of rules) {
    const row = await blocks.get(rule.id, user)
    pending.push({ rule, yaml: revision(row, rule) })
  }
  for (const { rule, yaml } of pending) {
    await blocks.save(rule.id, user, {
      yaml, expectedVersion: rule.version, summary: `#59 · Reglas eléctricas · ${rule.model}`
    })
  }
}
