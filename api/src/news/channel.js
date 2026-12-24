import { error } from '../shared/http.js'

// The deployment flag is the hard stop. An absent preference preserves the
// existing behaviour of installations that already enabled the worker.
async function read(tx, config) {
  if (!config.enabled) return { enabled: false, available: false, version: 0 }
  const row = (await tx("SELECT value FROM settings WHERE key='news_delivery'")).rows[0]
  return { enabled: !row || row.value?.enabled === true, available: true, version: row?.value?.version ?? 0 }
}

export async function deliveryEnabled(tx, config) {
  if (!config.enabled) return false
  // Serialize claims and approvals with pauses, including the first toggle.
  await tx("SELECT pg_advisory_xact_lock_shared(hashtext('sugar:news-delivery'))")
  return (await read(tx, config)).enabled
}

async function pending(tx) {
  return (await tx("SELECT count(*)::int AS n FROM news_deliveries WHERE state='pending'")).rows[0].n
}

export function createChannel({ q, transaction, config, mail }) {
  return {
    async status() {
      const state = await read(q, config)
      return { ...state, pending: await pending(q) }
    },
    async change(input) {
      if (!config.enabled) error(403, 'Envíos desactivados en el servidor / Server mail disabled')
      if (typeof input?.enabled !== 'boolean' || !Number.isSafeInteger(input.version) ||
          !Number.isSafeInteger(input.pending)) error(400, 'Solicitud inválida / Invalid request')
      if (input.enabled) {
        try { await mail.assertConfigured() } catch { error(503, 'SMTP no disponible / SMTP unavailable') }
      }
      return transaction(async tx => {
        await tx("SELECT pg_advisory_xact_lock(hashtext('sugar:news-delivery'))")
        const state = await read(tx, config)
        const count = await pending(tx)
        if (state.version !== input.version || (input.enabled && count !== input.pending)) {
          error(409, 'El estado cambió. Recarga y confirma de nuevo / State changed. Reload and confirm again')
        }
        const value = { enabled: input.enabled, version: state.version + 1 }
        await tx(`INSERT INTO settings(key,value) VALUES('news_delivery',$1)
          ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [value])
        return { ...value, available: true, pending: count }
      })
    },
  }
}
