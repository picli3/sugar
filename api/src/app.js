import { registerAvatarRoutes } from './profile/avatar.js'
import { createLibraryUpdates, recordLibraryReferences } from './projects/library-references.js'
import { registerNews } from './news/routes.js'
import { createNoticeRepository } from './notices/repository.js'
import { createNoticeService } from './notices/service.js'
import { registerNotices } from './notices/routes.js'
import { createSchematicRepository } from './schematics/repository.js'
import { createSchematicService } from './schematics/service.js'
import { registerSchematicRoutes } from './schematics/routes.js'
import { registerGithubLinkRoutes } from './github-link/routes.js'
import { createGithubIntegration } from './github-link/integration.js'
import { createMfaRepository } from './mfa/repository.js'
import { createMfaService } from './mfa/service.js'
import { registerMfaRoutes } from './mfa/routes.js'
import { createSecretBox } from './mfa/secrets.js'
import { registerOptOut, registerPreferences } from './news/preferences.js'
import express from 'express'
import cookieParser from 'cookie-parser'
import { asyncRoute, errorHandler, noStore } from './shared/http.js'
import { requireAdmin, requireEdit } from './auth/policies.js'
import { createSessionRepository } from './auth/sessions.js'
import { createAccessControls, limitsConfig, proxyList } from './security/limits.js'
import { apiHeaders, publicOrigin, requestOrigin } from './security/headers.js'
import { createAuthService } from './auth/service.js'
import { authenticate, registerAuthRoutes, registerSessionRoutes } from './auth/routes.js'
import { createUserRepository } from './users/repository.js'
import { createUserService } from './users/service.js'
import { registerUserRoutes } from './users/routes.js'
import { createProjectRepository } from './projects/repository.js'
import { createProjectService } from './projects/service.js'
import { createProjectPreview } from './projects/preview.js'
import { registerProjectRoutes, registerPublicProjectRoutes } from './projects/routes.js'
import { createBlockRepository } from './blocks/repository.js'
import { createBlockService } from './blocks/service.js'
import { registerBlockRoutes } from './blocks/routes.js'
import { createImageRepository } from './images/repository.js'
import { createImageService } from './images/service.js'
import { registerImageContentRoute, registerImageRoutes } from './images/routes.js'
import { registerCategoryRoutes } from './categories/routes.js'
import { projectCategoryIcons, validateCategory } from './categories.js'
import { replaceEmbeddedImages } from './images.js'
import { registerDocumentRoutes } from './documents.js'
import { createAiQuotas } from './ai/quotas.js'
import { createAiStorage } from './ai/storage.js'
import { registerAi } from './ai.js'
import { createProjectSyncService } from './github.js'
import { registerSyncRoutes } from './github/routes.js'
import { createReadiness, databaseProbe } from './monitoring/readiness.js'
import { securityAudit } from './monitoring/audit.js'
import { createAuditStore } from './monitoring/audit-store.js'
import { registrationConfig as loadRegistrationConfig, emailFeatureConfig } from './registration/config.js'
import { createRegistrationRepository, registrationSchemaReady } from './registration/repository.js'
import { createRegistrationService } from './registration/service.js'
import { registerRegistrationRoutes } from './registration/routes.js'
import { createMailService } from './mail/service.js'
import { registerMailRoutes } from './mail/routes.js'
import { createRecoveryRepository, recoverySchemaReady } from './recovery/repository.js'
import { createRecoveryService } from './recovery/service.js'
import { registerRecoveryRoutes, registerAccountEmailRoutes } from './recovery/routes.js'
import { createImageStorage } from './images/quotas.js'
import { registerImageStorageRoutes } from './images/quota-routes.js'
import { createDocumentStorage } from './document-storage/service.js'
import { createDocumentStorageRepository } from './document-storage/repository.js'
import { registerDocumentStorageRoutes } from './document-storage/routes.js'
import { createTotalStorage } from './storage-total/service.js'
import { registerTotalStorageRoutes } from './storage-total/routes.js'
import { createTrashRepository } from './trash/repository.js'
import { createTrashService } from './trash/service.js'
import { registerTrashRoutes } from './trash/routes.js'
import { createAccountExport } from './account/export.js'
import { registerAccountExportRoutes, registerAccountClosureRoutes } from './account/routes.js'
import { createAccountClosure } from './account/closure.js'
import { createPresenceRepository } from './presence/repository.js'
import { createPresenceService } from './presence/service.js'
import { registerPresence } from './presence/routes.js'

import { registerAccessRoutes, registerExternalRoutes } from './external-identities/routes.js'
import { createAccessRepository } from './external-identities/access-repository.js'
import { createAccessService } from './external-identities/access.js'
import { enabledProviders } from './external-identities/provider.js'
import { createProfileDefaults } from './external-identities/profile.js'
import { xAdapter } from './external-identities/x.js'
import { createExternalService } from './external-identities/service.js'
import { createExternalIdentities, externalLogin } from './external-identities/repository.js'

// Composition only: no DB initialization, listener, timers or background workers.
// Query, transaction, session secret and GitHub operations belong to the caller.
export function createApp({ q, transaction, secret, externalEnv = process.env, externalAdapters = {}, profileRequest, enqueue, syncOne, callProvider, auditWriter, sendVerification, mailService, githubEnv = process.env, githubClient, mfaKey = process.env.MFA_ENCRYPTION_KEY, mfaEnrollmentEnabled = process.env.MFA_ENROLLMENT_ENABLED === 'true', newsConfig = { enabled: false }, noticeConfig = { enabled: false }, registrationConfig = loadRegistrationConfig(), recoveryConfig = emailFeatureConfig(process.env, 'ACCOUNT_RECOVERY_ENABLED'), sessionSecure = process.env.SESSION_SECURE === 'true', accessConfig = limitsConfig(), trustedProxies = process.env.TRUSTED_PROXIES || '', origin = process.env.PUBLIC_ORIGIN || '' }) {
  const app = express()
  app.set('trust proxy', proxyList(trustedProxies))
  app.disable('x-powered-by')
  app.disable('etag')
  // Server-generated ID shared by the response header, audit event and failure log line.
  app.use('/api', (req, res, next) => { req.requestId = crypto.randomUUID(); res.set('X-Request-Id', req.requestId); next() })
  app.use('/api', apiHeaders, requestOrigin(publicOrigin(origin)))
  const controls = createAccessControls({ secret, config: accessConfig })
  app.use('/api', controls.api)
  app.use('/api', securityAudit({ write: auditWriter }))
  app.patch('/api/projects/:id/settings', express.json({ limit: '4kb' }))
  app.post(['/api/me/github/authorize', '/api/me/github/complete', '/api/me/github/disconnect', '/api/login/mfa/recover', '/api/login/mfa', '/api/me/mfa/enroll', '/api/me/mfa/confirm', '/api/me/mfa/recovery-codes', '/api/me/mfa/disable', '/api/login', '/api/me/password', '/api/me/close', '/api/me/email', '/api/users', '/api/registration/request', '/api/registration/verify', '/api/recovery/request', '/api/recovery/reset', '/api/recovery/confirm-email'], express.json({ limit: '4kb' }))
  app.put('/api/projects/:id/favorite', express.json({ limit: '1kb' }))
  app.put('/api/mail', express.json({ limit: '8kb' }))
  app.use(['/api/auth/external', '/api/me/access'], express.json({ limit: '4kb' }))
  app.use(express.json({ limit: '3mb' }))
  app.use(cookieParser())

  const userRepository = createUserRepository(q, transaction)
  const mfaBox = createSecretBox(mfaKey), mfaRepository = createMfaRepository({ q, transaction, secretBox: mfaBox })
  const mfa = createMfaService({ repository: mfaRepository, users: userRepository, secretBox: mfaBox, enrollmentEnabled: mfaEnrollmentEnabled, runCredential: controls.runCredential })
  const auth = createAuthService({ users: userRepository, sessions: createSessionRepository(q, transaction), secret, runCredential: controls.runCredential, mfaChallenges: mfaRepository.challenges })
  const mail = mailService || createMailService({ q })
  const recovery = createRecoveryService({ repository: createRecoveryRepository(q, transaction), config: recoveryConfig, mail, runCredential: controls.runCredential })
  const github = createGithubIntegration({ q, transaction, env: githubEnv, client: githubClient, runCredential: controls.runCredential })
  const imageStorage = createImageStorage({ q, transaction })
  const documentStorage = createDocumentStorage({ repository: createDocumentStorageRepository(q), transaction })
  const schematics = createSchematicService(createSchematicRepository(q))
  const images = createImageService(createImageRepository(q), imageStorage)
  const migrateEmbeddedImages = (yaml, kind, tx, options) => replaceEmbeddedImages(yaml, kind, tx, { ...options, storage: imageStorage })
  const blockRepository = createBlockRepository(q)
  const projectRepository = createProjectRepository(q)
  const notices = createNoticeService({ notices: createNoticeRepository(q), mailEnabled: noticeConfig.enabled })
  const projects = createProjectService({
    recordNotice: notices.record,
    recordLibraryReferences, libraryUpdates: createLibraryUpdates(q, blockRepository),
    projects: projectRepository, transaction, enqueue, syncTargets: github.targets, storage: documentStorage,
    categoryIcons: yaml => projectCategoryIcons(yaml, q), replaceEmbeddedImages: migrateEmbeddedImages, attachImages: images.attach, attachSchematics: schematics.attach,
  })
  const blocks = createBlockService({ blocks: blockRepository, transaction, storage: documentStorage, validateCategory, replaceEmbeddedImages: migrateEmbeddedImages, attachImages: images.attach, schematics })
  const sync = createProjectSyncService({ query: q, projects, targets: github.targets, synchronize: syncOne || (() => github.worker.tick()) })

  // Public endpoints must precede the session middleware, just as before.
  app.get('/api/health', (_, res) => res.json({ ok: true }))
  const probe = databaseProbe(q)
  const ready = createReadiness({ probe: async () => (await probe()) && (!registrationConfig.enabled || await registrationSchemaReady(q)) && (!recoveryConfig.enabled || await recoverySchemaReady(q)) })
  app.get('/api/ready', asyncRoute(async (_req, res) => {
    const ok = await ready()
    if (!ok) res.set('Retry-After', '1')
    res.status(ok ? 200 : 503).json({ ok })
  }))
  registerImageContentRoute(app, images, auth)
  registerSchematicRoutes(app, schematics, auth)
  const preview = createProjectPreview(projectRepository, images, publicOrigin(origin) || 'http://localhost:8088')
  registerPublicProjectRoutes(app, projects, preview)
  const profiles = createProfileDefaults({ q, transaction, request: profileRequest })
  const signIn = externalLogin(transaction, auth)
  registerAuthRoutes(app, { auth, profiles, sessionSecure, loginGate: controls.login, mfaGate: controls.mfa })
  const external = createExternalService({
    providers: enabledProviders(externalEnv, origin, { ...externalAdapters, x: externalAdapters.x || xAdapter(externalEnv) }),
    registration: registrationConfig, identities: createExternalIdentities(q, transaction),
    login: async (identity, id) => profiles.afterLogin(await signIn(identity, id), identity),
    sendVerification: sendVerification || mail.sendVerification,
  })
  registerExternalRoutes(app, { sessionSecure, controls, service: external })
  registerRegistrationRoutes(app, {
    registration: createRegistrationService({ repository: createRegistrationRepository(q, transaction), config: registrationConfig, sendVerification: sendVerification || mail.sendVerification, runCredential: controls.runCredential }),
    gate: controls.registration,
  })
  registerRecoveryRoutes(app, { recovery, gate: controls.recovery })
  registerOptOut(app, q)
  app.use('/api', authenticate(auth))
  registerPreferences(app, q)
  registerAvatarRoutes(app, { q, transaction })
  registerNews(app, { q, transaction, mail, config: { ...newsConfig, origin: newsConfig.origin || publicOrigin(origin) }, secret, gate: controls.credentials })
  registerNotices(app, notices)

  app.post('/api/me/password', controls.credentials)
  app.post('/api/me/close', controls.credentials)
  app.post('/api/users', controls.credentials)
  registerMfaRoutes(app, { mfa, gate: controls.credentials, auth, sessionSecure })
  registerSessionRoutes(app, auth)
  registerAccessRoutes(app, { auth, sessionSecure, controls, access: createAccessService({
    repository: createAccessRepository({ q, transaction, secretBox: mfaBox }), users: userRepository,
    external, profiles, mail, runCredential: controls.runCredential,
  }) })
  registerAccountEmailRoutes(app, { recovery, gate: [controls.credentials, controls.emailChange] })
  registerMailRoutes(app, { mail, gate: controls.credentials })
  registerImageRoutes(app, images)
  registerImageStorageRoutes(app, imageStorage)
  registerDocumentStorageRoutes(app, documentStorage)
  registerTotalStorageRoutes(app, createTotalStorage({ q, transaction }))
  registerTrashRoutes(app, createTrashService({ trash: createTrashRepository(q), transaction }))
  registerAccountExportRoutes(app, createAccountExport({ transaction }))
  registerAccountClosureRoutes(app, createAccountClosure({ query: q, transaction, runCredential: controls.runCredential }))
  registerDocumentRoutes(app, q, projects)
  registerUserRoutes(app, createUserService(userRepository, { runCredential: controls.runCredential, passwordChanged: recovery.passwordChanged }))
  registerCategoryRoutes(app, { query: q, transaction, storage: documentStorage })
  registerBlockRoutes(app, blocks)
  registerGithubLinkRoutes(app, { links: github.links, credentialGate: controls.credentials, providerGate: controls.github })
  app.patch('/api/projects/:id/settings', (req,res,next) => {
    if (req.body && ['sync_installation_id','sync_repository_id','sync_confirm_public'].some(key => Object.hasOwn(req.body,key))) return controls.github(req,res,next)
    next()
  })
  registerProjectRoutes(app, projects, preview)
  registerPresence(app, createPresenceService({ presence: createPresenceRepository(q), access: projectRepository.access }))
  registerSyncRoutes(app, sync)
  const auditStore = createAuditStore({ q })
  app.get('/api/audit', noStore, asyncRoute(async (req, res) => res.json(await auditStore.list(req.user, req.query))))
  // Preserve the established AI module and its request-based policy interface.
  registerAi(app, {
    q, callProvider, quota: createAiQuotas({ q, transaction, storage: createAiStorage(createDocumentStorageRepository(q)) }),
    requireAdmin: req => requireAdmin(req.user),
    requireEdit: req => requireEdit(req.user),
    requireProject: (req, edit = false, ownerOnly = false) => projects.get(req.params.id, req.user, { edit, ownerOnly }),
  })
  app.use(errorHandler)
  return app
}
