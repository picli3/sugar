import { pool, transaction } from '../../src/db.js'
import { catalogService } from './service.js'
import { applyRevisions } from './revisions.js'
import rules from './rules.json' with { type: 'json' }

const preview = new Error('Simulación')
try {
  await transaction(async tx => {
    const user = (await tx("SELECT id,role FROM users WHERE id=$1 AND role='Admin' AND active AND closed_at IS NULL FOR SHARE", [process.env.CATALOG_ADMIN_ID])).rows[0]
    if (!user) throw Error('Se requiere CATALOG_ADMIN_ID de un administrador activo')
    await applyRevisions(catalogService(tx), user, rules)
    if (process.argv[2] !== '--apply') throw preview
  })
  console.log(`Revisiones guardadas · ${rules.length}`)
} catch (error) {
  if (error !== preview) throw error
  console.log(`Revisiones verificadas sin guardar · ${rules.length}`)
} finally {
  await pool.end()
}
