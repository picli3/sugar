const roles = { es: { editor: 'edición', reader: 'lectura' }, en: { editor: 'edit', reader: 'read' } }
export const maxAttempts = 5

// Names are written by other people: keep them on one line and bounded.
const plain = (value, limit) => {
  const text = [...String(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim()]
  return text.length > limit ? text.slice(0, limit).join('') + '…' : text.join('')
}

export function renderNotice(notice, origin) {
  const en = notice.language === 'en', name = plain(notice.project_name, 120)
  const actor = notice.actor ? plain(notice.actor, 60) : en ? 'A Sugar user' : 'Un usuario de Sugar'
  const role = roles[en ? 'en' : 'es'][notice.role]
  const [subject, body] = {
    granted: en
      ? [`You now have access to ${name}`, `${actor} gave you ${role} access to the project “${name}”.`]
      : [`Ya tienes acceso a ${name}`, `${actor} te dio acceso de ${role} al proyecto «${name}».`],
    changed: en
      ? [`Your access to ${name} changed`, `${actor} changed your access to the project “${name}”. You now have ${role} access.`]
      : [`Cambió tu acceso a ${name}`, `${actor} cambió tu acceso al proyecto «${name}». Ahora tienes acceso de ${role}.`],
    revoked: en
      ? [`Your access to ${name} was removed`, `${actor} removed your access to the project “${name}”.`]
      : [`Se retiró tu acceso a ${name}`, `${actor} retiró tu acceso al proyecto «${name}».`],
  }[notice.kind]
  const date = new Intl.DateTimeFormat(en ? 'en' : 'es', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(notice.created_at)) + ' UTC'
  const text = [body, (en ? 'Date: ' : 'Fecha: ') + date]
  if (notice.kind !== 'revoked' && notice.project_id) {
    text.push((en ? 'Open the project (sign-in required):' : 'Abrir el proyecto (requiere iniciar sesión):') + `\n${origin}/#project=${notice.project_id}`)
  }
  return { subject: 'Sugar · ' + subject, text: text.join('\n\n') }
}

// Retry only when the server cannot have accepted the message. After a lost reply, a second
// attempt could duplicate it, so the outcome is recorded as uncertain instead.
// Nodemailer also labels connections dropped mid-delivery as CONN, so the command proves nothing.
const beforeSending = new Set(['EDNS', 'ETLS', 'EAUTH', 'ENOAUTH', 'EOAUTH2', 'EPROXY', 'SECRET_CONFIG'])
export function mailOutcome(error, attempt) {
  const response = Number.isInteger(error?.responseCode) ? error.responseCode : 0
  const connecting = error?.syscall === 'connect' || (!!error?.timeoutType && error.timeoutType !== 'SOCKET_TIMEOUT')
  const transient = beforeSending.has(error?.code) || connecting || (response >= 400 && response < 500)
  // Only a short code is stored: SMTP replies may contain addresses.
  const code = response ? `SMTP_${response}` : /^E[A-Z0-9]{2,20}$|^SECRET_CONFIG$/.test(error?.code) ? error.code : 'UNKNOWN'
  return { state: transient ? (attempt < maxAttempts ? 'pending' : 'failed') : response >= 500 ? 'failed' : 'uncertain', code }
}

// Sends at most one message and reports whether there was one to process.
export function createNoticeWorker({ notices, transaction, mail, config }) {
  return async function tick() {
    if (!config.enabled) return false
    const job = await transaction(tx => notices.claim(tx))
    if (!job) return false
    if (!job.allowed) return true
    let outcome = { state: 'accepted', code: null }
    try { await mail.sendNews(job.email, renderNotice(job, config.origin)) }
    catch (e) { outcome = mailOutcome(e, job.attempt) }
    await notices.settle(job.id, outcome.state, outcome.code)
    return true
  }
}
