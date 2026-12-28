import './config/load-env.js'
import { createNewsWorker } from './news/campaigns.js'
import { createNoticeRepository } from './notices/repository.js'
import { createNoticeWorker } from './notices/mail.js'
import { reportFailure } from './shared/logging.js'
import { createApp } from './app.js'
import { createAuditStore } from './monitoring/audit-store.js'
import { q, pool, transaction, signingSecret } from './db.js'
import { verifyRuntime } from './database/access.js'
import { enqueue, startSync, syncOne } from './github.js'
import { registrationConfig, emailFeatureConfig } from './registration/config.js'
import { registrationSchemaReady } from './registration/repository.js'
import { createMailService } from './mail/service.js'
import { recoverySchemaReady } from './recovery/repository.js'
import { googleAdapter } from './external-identities/google.js'
import { githubAdapter } from './external-identities/github.js'

async function start() {
  for (let attempt = 1; ; attempt++) {
    try { await verifyRuntime(q); break }
    catch (e) {
      if (attempt >= 30 || ['DATABASE_CONFIG','SECRET_CONFIG'].includes(e.code)) throw e
      reportFailure('Database startup retry', e)
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
  }
  const secret = await signingSecret()
  const registration = registrationConfig()
  const newsConfig = emailFeatureConfig(process.env, 'NEWS_MAIL_ENABLED')
  const noticeConfig = emailFeatureConfig(process.env, 'PROJECT_NOTICE_MAIL_ENABLED')
  const recovery = emailFeatureConfig(process.env, 'ACCOUNT_RECOVERY_ENABLED')
  if (registration.enabled && !(await registrationSchemaReady(q))) throw Object.assign(Error('Registration requires database migration'), { code: 'DATABASE_CONFIG' })
  if (recovery.enabled && !(await recoverySchemaReady(q))) throw Object.assign(Error('Account recovery requires database migration'), { code: 'DATABASE_CONFIG' })
  const mail = createMailService({ q })
  if (registration.enabled || recovery.enabled || newsConfig.enabled || noticeConfig.enabled) await mail.assertConfigured()
  // Audit events go to stdout (container log) and the durable table; a failed insert never alters the response.
  const auditStore = createAuditStore({ q })
  const auditWriter = event => { console.log(JSON.stringify(event)); return auditStore.write(event) }
  const app = createApp({ q, transaction, secret, enqueue, syncOne, auditWriter, newsConfig, noticeConfig, registrationConfig: registration, recoveryConfig: recovery, mailService: mail,
    externalAdapters: { google: googleAdapter(), github: githubAdapter() } })
  startSync()
  if (newsConfig.enabled) {
    const tick = createNewsWorker({ q, transaction, mail, config: newsConfig })
    async function deliver() {
      try { await tick() } catch { reportFailure('News queue unavailable', {}) }
      setTimeout(deliver, 10000).unref()
    }
    void deliver()
  }
  if (noticeConfig.enabled) {
    const tick = createNoticeWorker({ notices: createNoticeRepository(q), transaction, mail, config: noticeConfig })
    async function deliverNotices() {
      // Drain a short backlog, then wait, so one round stays bounded.
      try { for (let sent = 0; sent < 20 && await tick(); sent++); } catch { reportFailure('Notice queue unavailable', {}) }
      setTimeout(deliverNotices, 10000).unref()
    }
    void deliverNotices()
  }
  const listener = app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => console.log('API ready', listener.address().port))
}
await start().catch(async error => { reportFailure('API startup failed', error); await pool.end(); process.exitCode = 1 })
