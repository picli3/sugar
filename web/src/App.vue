<script setup lang="ts">
import './workspace.css'
import './blueprint.css'
import { ViewColumnsIcon, LockClosedIcon, GlobeAltIcon } from '@heroicons/vue/24/outline'
import AuthorAvatar from './AuthorAvatar.vue'
import ProjectThumbnail from './ProjectThumbnail.vue'
import SidebarToggleIcon from './SidebarToggleIcon.vue'
import ProjectUpdates from './ProjectUpdates.vue'
import NewsBell from './NewsBell.vue'
import { noticeLabels, takeProjectLink, resumeNoticeLink } from './notices'
import type { AccountAction } from './userAccess'
import { usePagedList } from './pagination'
import CollectionControls from './CollectionControls.vue'
import CollectionSortHeader from './CollectionSortHeader.vue'
import { projectPath, type ProjectScope, collectionPath, collectionViewPreference, emptyCollectionFilters, hasCollectionFilters, formatBytes, saveCollectionView, sortCollection, type CollectionFilters, type CollectionSortField } from './collectionView'
import { StarIcon } from '@heroicons/vue/24/outline'
import { useBlockCatalog } from './blockCatalogLoader'
import { useCategoryContext } from './categoryContext'
import CategoryPagesControl from './CategoryPagesControl.vue'
import DocumentLimitsHint from './DocumentLimitsHint.vue'
import NewsPreferences from './NewsPreferences.vue'
import GalleryPage from './GalleryPage.vue'
import type { GalleryImage } from './types'
import TrashPanel from './TrashPanel.vue'
import GithubProjectTarget from './GithubProjectTarget.vue'
import { takeGithubCallback, githubMessage, githubText } from './github'
import { createExternalFlow, enabledExternal, returnTarget, takeExternalEntry, takeExternalProof, takeExternalReturn, type ExternalEntry, type ExternalFlow, type ExternalProvider, type ReturnTarget } from './externalAccess'
import { takeLinkReturn } from './accessMethods'
import ExternalAccess from './ExternalAccess.vue'
import ExternalProviders from './ExternalProviders.vue'
import MfaLoginForm from './MfaLoginForm.vue'
import type { MfaChallenge } from './mfa'
import PrivacyHelp from './PrivacyHelp.vue'
import CanvasControls from './CanvasControls.vue'
import GettingStarted from './GettingStarted.vue'
import DraftNotices from './DraftNotices.vue'
import RevisionNotice from './RevisionNotice.vue'
import SchematicDownload from './SchematicDownload.vue'
import { schematicDownloadUrl, schematicMaxBytes } from './schematics'
import { hasNotes, notePreview, outdatedVersion, uniqueLibraryIds } from './nodeBadges'
import { clearUserDrafts, loadDraft, purgeExpiredDrafts, removeDraft, saveDraft, type Draft } from './drafts'
import ShortcutDialog from './ShortcutDialog.vue'
import { organizeBlocks, layoutBlocks } from './blockLayout'
import { createDiagramHistory, editorCommand, copyFragment, pasteFragment, type DiagramFragment } from './editorCommands'
import EditorHelp from './EditorHelp.vue'
import HelpLink from './HelpLink.vue'
import HelpLinks from './HelpLinks.vue'
import { templateDiagram, templateIds, templateInfo, type TemplateId } from './projectTemplates'
import { clampPanelWidth, panelWidthFromKey, panelWidthFromPointer, panelWidthLimits, panelWidthMax, storedPanelWidth } from './panelWidth'
import { canvasShortcut, copyDiagramNode } from './canvasShortcuts'
import { selectedId, type SelectionChange } from './canvasSelection'
import { sessionRequest } from './sessionRequest'
import { startPresence } from './presence'
import { revisionLabels, startRevisionSync, withoutAuthorLines, type BoardState, type RemoteRevision } from './revisionSync'
import { mergeDiagrams, readDiagram, type Side } from './diagramMerge'
import { combineRevisions, mergeLabels, mergeText, saveRevision, type Rejected } from './revisionMerge'
import { decide, finishResolution, prepareResolution, type Prepared, type Resolution, type Target } from './conflictResolution'
import { resolutionText } from './resolutionText'
import ConflictResolver from './ConflictResolver.vue'
import { defineAsyncComponent, computed, nextTick, onMounted, onUnmounted, provide, ref, shallowRef, watch } from 'vue'
import { VueFlow, useVueFlow, type Connection } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { toPng, toSvg } from 'html-to-image'
import { createExportFrame } from './exportFrame'
import YAML from 'yaml'
import { parseHardwareYaml } from './hardwareYaml'
import { applyTextAuthors, claimTexts, textSignature, withoutTextAuthors, type TextAuthor } from './textAuthors'
import { embedMarkup } from './embed'
import { ArrowDownTrayIcon, ArrowPathIcon, QuestionMarkCircleIcon, BookOpenIcon, ChatBubbleLeftEllipsisIcon, ArrowUpCircleIcon, ArrowRightStartOnRectangleIcon, ArrowTopRightOnSquareIcon, ArrowUpTrayIcon, Bars3Icon, CheckCircleIcon, ClockIcon, CodeBracketIcon, Cog6ToothIcon, CpuChipIcon, CubeIcon, ExclamationCircleIcon, LinkIcon, PhotoIcon, PlusIcon, FolderIcon, ShareIcon, SparklesIcon, TrashIcon, UsersIcon, WrenchScrewdriverIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import BlockSymbol from './BlockSymbol.vue'
import { sharedImageUrl } from './imageAccess'
import CategorySymbol from './CategorySymbol.vue'
import IconPicker from './IconPicker.vue'
import type { CategoryIconMap, CategoryIconKey } from './categoryIcons'
import AiPanel from './AiPanel.vue'
import ProjectMembers from './ProjectMembers.vue'
import ProjectTeam from './ProjectTeam.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import TextField from './TextField.vue'
import SelectField from './SelectField.vue'
import RegistrationForm from './RegistrationForm.vue'
import AccountRecoveryForm from './AccountRecoveryForm.vue'
import { takeAccountAction } from './accountRecovery'
import { takeVerificationToken } from './registration'
import RoutedEdge from './RoutedEdge.vue'
import LibraryPage from './LibraryPage.vue'
import BlockCatalog from './BlockCatalog.vue'
import BlockCatalogStatus from './BlockCatalogStatus.vue'
import { headerStyle, safeHexColor } from './blockAppearance'
import { isBidirectionalEdge as bothPortsBidirectional } from './edgeDirection'
import { messages } from './i18n'
import type { Annotation } from './types'
import AnnotationInspector from './AnnotationInspector.vue'
import AnnotationTools from './AnnotationTools.vue'
import BoardAnnotation from './BoardAnnotation.vue'
import { usesOutputRail, resolveVoltages } from './voltageGraph.js'
import VoltageDetails from './VoltageDetails.vue'
import VoltageReport from './VoltageReport.vue'
import VoltageTrace from './VoltageTrace.vue'
import { checkLabel, voltageText, type VoltageTarget } from './voltageDiagnostics'
import NodePort from './NodePort.vue'
import NodeProperties from './NodeProperties.vue'
import { blockProperties, formatProperty } from './propertyDisplay'
import PortCompatibility from './PortCompatibility.vue'
import { connectedPorts, powerConflict, powerEditConflict, supportsConnections, supportsLogic, voltageIssue } from './portCompatibility'
import type { Port, Block, CatalogBlockItem, Category, Diagram, DiagramNode, LibraryItem, ProjectItem, ProjectListItem, Revision, Role, User } from './types'

const user = ref<User | null>(null)
const profilePhoto = ref<string | null>(null)
let profileVersion = 0
async function refreshProfile() {
  const id = user.value?.id, version = ++profileVersion
  if (!id) return
  try {
    const profile = await api('/me/avatar')
    if (version !== profileVersion || user.value?.id !== id) return
    profilePhoto.value = profile.avatar ?? null
    if ('display_name' in profile) user.value.display_name = profile.display_name
  } catch { /* The navigation still works without an avatar. */ }
}
watch(() => user.value?.id, () => { profilePhoto.value = null; void refreshProfile() })
// Every signed-in screen signals presence. Public, shared and embedded views have no user here.
let stopPresence: (() => void) | undefined
watch(() => user.value?.id, id => {
  stopPresence?.()
  stopPresence = id ? startPresence({ send: () => api('/presence', 'POST') }) : undefined
})
onUnmounted(() => stopPresence?.())
function saveProfileName(name: string | null) {
  if (user.value) user.value.display_name = name
  void refreshProfile()
}
const startup = ref<'checking' | 'ready' | 'failed'>('checking')
const githubCallback = ref(takeGithubCallback(window.location, window.history))
// Sign-in returns (#72) use other paths than the repository callback above.
const externalEntry = takeExternalEntry(window.location, window.history), externalReturn = takeExternalReturn()
// Linking from Settings (#73) returns to the same address but needs the open session.
const linkReturn = ref(takeLinkReturn(externalEntry))
const SettingsPage = defineAsyncComponent(() => import('./SettingsPage.vue'))
const UserManagement = defineAsyncComponent(() => import('./UserManagement.vue'))
const compactScreen = window.matchMedia('(max-width: 1024px)')
const smallScreen = ref(compactScreen.matches)
const compact = computed(() => smallScreen.value || page.value === 'editor')
const navigation = ref<HTMLDialogElement>()
function resizeNavigation() { smallScreen.value = compactScreen.matches }
function closeNavigation() {
  if (navigation.value instanceof HTMLDialogElement) navigation.value.close()
}
function onNavigationClick(event: MouseEvent) {
  if (compact.value && event.target instanceof Element && event.target.closest('button')) {
    closeNavigation()
    nextTick(focusMain)
  }
}
function onBackdropClick(event: MouseEvent) {
  const dialog = navigation.value
  if (dialog instanceof HTMLDialogElement && event.clientX > dialog.getBoundingClientRect().right) closeNavigation()
}
onMounted(() => compactScreen.addEventListener('change', resizeNavigation))
onUnmounted(() => compactScreen.removeEventListener('change', resizeNavigation))
const sidebarCollapsed = ref(localStorage.getItem('sidebarCollapsed') === 'true')
const paletteCollapsed = ref(true)
const inspectorCollapsed = ref(true)
// The key keeps its historical name: the width now applies to every tab of the panel.
const yamlPanelWidth = ref(storedPanelWidth(localStorage.getItem('yamlPanelWidth')))
const viewportWidth = ref(window.innerWidth)
const panelWidth = computed(() => clampPanelWidth(yamlPanelWidth.value, viewportWidth.value))
const panelResizing = ref(false)
const editorLayout = ref<HTMLElement>()
const trackViewport = () => { viewportWidth.value = window.innerWidth }
onMounted(() => window.addEventListener('resize', trackViewport))
onUnmounted(() => window.removeEventListener('resize', trackViewport))
function startPanelResize(event: PointerEvent) {
  if (event.button !== 0 || !editorLayout.value) return
  event.preventDefault()
  const handle = event.currentTarget as HTMLElement, right = editorLayout.value.getBoundingClientRect().right
  handle.setPointerCapture(event.pointerId)
  panelResizing.value = true
  const move = (e: PointerEvent) => { yamlPanelWidth.value = panelWidthFromPointer(right, e.clientX, window.innerWidth) }
  const stop = () => {
    panelResizing.value = false
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', stop)
    handle.removeEventListener('pointercancel', stop)
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', stop)
  handle.addEventListener('pointercancel', stop)
}
function resizePanelWithKey(event: KeyboardEvent) {
  const next = panelWidthFromKey(panelWidth.value, event.key, event.shiftKey, window.innerWidth)
  if (next === null) return
  event.preventDefault()
  yamlPanelWidth.value = next
}
const libraryWide = ref(localStorage.getItem('libraryWide') === 'true')
watch(yamlPanelWidth, value => localStorage.setItem('yamlPanelWidth', String(value)))
watch(libraryWide, value => localStorage.setItem('libraryWide', String(value)))
watch(sidebarCollapsed, value => localStorage.setItem('sidebarCollapsed', String(value)))
const page = ref<'projects' | 'editor' | 'library' | 'gallery' | 'trash' | 'users' | 'settings'>('projects')
const busy = ref(false), notice = ref(''), errorMessage = ref('')
const loginEmail = ref(''), loginPassword = ref(''), mfaChallenge = ref<MfaChallenge>(), mfaSessionEpoch = ref(0)
// Public, shareable privacy page: /?privacy works signed in or out.
const privacyOpen = ref(new URLSearchParams(window.location.search).has('privacy'))
function openPrivacy() { history.pushState(null, '', '/?privacy'); privacyOpen.value = true; window.scrollTo(0, 0) }
function closePrivacy() { history.pushState(null, '', '/'); privacyOpen.value = false }
window.addEventListener('popstate', () => { privacyOpen.value = new URLSearchParams(window.location.search).has('privacy') })
const publicLanguage = ref<'es' | 'en'>(externalReturn.language || 'es'), registrationEnabled = ref(false), registrationOpen = ref(false)
const unsubscribeToken = /^#unsubscribe=([a-f0-9]{64})$/.exec(location.hash)?.[1]
if (unsubscribeToken) window.history.replaceState(null, '', location.pathname)
const verificationToken = ref(takeVerificationToken(window.location, window.history))
const accountAction = ref(takeAccountAction(window.location, window.history)), recoveryOpen = ref(false), recoveryEnabled = ref(false)
const externalProviders = ref<ExternalProvider[]>([]), external = shallowRef<ExternalFlow>()
// The project that was open when the session ended. An external sign-in reopens it for the same person.
const accessTarget = ref<ReturnTarget | null>(externalReturn.target)
const projectView = ref(collectionViewPreference('projects')), imageView = ref(collectionViewPreference('images'))
const projectScope = ref<ProjectScope>('mine')
const projectScopes = [
  { id: 'mine', icon: FolderIcon },
  { id: 'shared', icon: ShareIcon },
  { id: 'public', icon: GlobeAltIcon },
  { id: 'others', icon: UsersIcon },
] as const
const projectFilters = ref(emptyCollectionFilters()), imageFilters = ref(emptyCollectionFilters())
const hasProjectFilters = computed(() => hasCollectionFilters(projectFilters.value))
watch(projectView, value => saveCollectionView('projects', value))
watch(imageView, value => saveCollectionView('images', value))
const projectPages = usePagedList<ProjectListItem>(path => api(path), () => projectPath(projectScope.value, projectFilters.value), item => item.id)
const projects = projectPages.items, projectsCursor = projectPages.cursor, projectsLoading = projectPages.loading
const blockCatalog = useBlockCatalog(
  (path, signal) => api(path, 'GET', undefined, false, signal),
  rows => categoryContext.ensure(rows.flatMap(catalogCategorySlugs)),
)
const { items: blocks, status: catalogStatus, failure: catalogFailure } = blockCatalog
const userPages = usePagedList<User>(path => api(path), '/users/page', item => item.id)
const users = userPages.items, usersCursor = userPages.cursor, usersLoading = userPages.loading
const categoryContext = useCategoryContext(api)
const categories = categoryContext.items, categoriesCursor = categoryContext.pages.cursor, categoriesLoading = categoryContext.loading
const projectIcons = ref<CategoryIconMap>({})
let projectIconGeneration = 0
const newCategoryName = ref(''), newCategoryParent = ref(''), categoryEdits = ref<Record<string, string>>({})
const newCategoryIcon = ref<string | null>(''), categoryIconEdits = ref<Record<string, CategoryIconKey | null>>({})
watch(newCategoryParent, parent => { newCategoryIcon.value = parent ? null : '' })
watch(categories, rows => { for (const row of rows) { if (!(row.id in categoryEdits.value)) categoryEdits.value[row.id] = row.name; if (!(row.id in categoryIconEdits.value)) categoryIconEdits.value[row.id] = row.icon } }, { flush: 'sync' })
const categoryIconMap = computed<CategoryIconMap>(() => ({ ...projectIcons.value, ...Object.fromEntries(categories.value.map(c => [c.slug,c.icon])) }))
const pendingBlockRestore = ref<number | null>(null), restoreCategory = ref(''), restoreSubcategory = ref('')
const project = ref<ProjectItem | null>(null)
const projectSettings = ref({ visibility: 'private' as 'public' | 'private', sync_repository: '', sync_branch: 'main' })
type SettingsHistory = { id: string; before: { visibility: string; sync_repository: string | null }; after: { visibility: string; sync_repository: string | null }; created_at: string; author: string | null }
const settingsHistoryPages = usePagedList<SettingsHistory>(path => api(path), () => `/projects/${project.value!.id}/settings/history/page`, item => item.id)
const projectSettingsHistory = settingsHistoryPages.items, settingsHistoryCursor = settingsHistoryPages.cursor, settingsHistoryLoading = settingsHistoryPages.loading
const projectSyncJobs = ref<any[]>([]), shareUrl = ref(''), embedCode = ref('')
const sharedProject = ref<ProjectItem | null>(null), shareError = ref('')
provide('imageUrl', (image: string) => sharedProject.value ? sharedImageUrl(image, new URLSearchParams(window.location.search).get('share')) : image)
const sharedSelection = ref<string | null>(null)
const sharedNode = computed(() => sharedNodes.value.find(n => n.id === sharedSelection.value))
const sharedVoltages = ref<ReturnType<typeof resolveVoltages>>()
const voltages = computed(() => resolveVoltages(diagram.value))
const sharedNodes = ref<any[]>([]), sharedEdges = ref<any[]>([])
const diagram = ref<Diagram>({ name: '', nodes: [], edges: [] })
// Public identities of text authors in the open project, received only by its team.
const textPeople = ref<Record<string, TextAuthor>>({})
const flowNodes = ref<any[]>([]), flowEdges = ref<any[]>([])
const selectedNode = ref<string | null>(null), selectedEdge = ref<string | null>(null)
const panel = ref<'properties' | 'yaml' | 'history' | 'settings' | 'ai' | 'help'>('properties')
const yamlDraft = ref(''), yamlDirty = ref(false), yamlError = ref(''), changeSummary = ref('')
// #27 unsaved-work recovery: local drafts per user+project and explicit conflict decisions.
type SaveConflict = { revision: number; optional?: boolean } & Partial<Pick<Rejected, 'reason' | 'conflicts' | 'message'>>
const pendingDraft = ref<Draft | null>(null), saveConflict = ref<SaveConflict | null>(null), draftBaseline = ref(''), expectedRevisionOverride = ref<number | null>(null)
const draftStore = () => { try { return window.localStorage } catch { return null } }
const savingProject = ref(false), saveFailed = ref(false)
const saveState = computed(() => {
  if (saveConflict.value) return 'revisionConflict'
  if (pendingDraft.value) return 'draftTitle'
  if (savingProject.value) return 'savingProject'
  if (yamlDirty.value) return 'unappliedYaml'
  if (saveFailed.value) return 'saveFailed'
  return yamlDraft.value === draftBaseline.value ? 'projectSaved' : 'savePending'
})
const saveLabel = computed(() => t('save') + ' · ' + t(saveState.value))
watch(yamlDraft, () => { saveFailed.value = false })
let draftTimer = 0
function stopDraftTimer() { window.clearTimeout(draftTimer); draftTimer = 0 }
// Properties this editor doesn't know are kept: when combining versions, a missing one means it was deleted.
function graphEdges(): Diagram['edges'] {
  const saved = new Map(diagram.value.edges.map(e => [e.id, e]))
  return flowEdges.value.map(e => {
    const { route: _route, ...edge } = saved.get(e.id) || {} as Partial<Diagram['edges'][number]>
    return { ...edge, id: e.id, source: e.source, target: e.target, sourcePort: e.sourceHandle, targetPort: e.targetHandle, ...(e.data?.route ? { route: e.data.route } : {}) }
  })
}
function graphSnapshot() {
  const positions = new Map(flowNodes.value.map(n => [n.id, n.position]))
  const nodes = diagram.value.nodes.filter(n => positions.has(n.id)).map(n => ({ ...n, position: positions.get(n.id) || n.position }))
  return YAML.stringify({ ...diagram.value, nodes, edges: graphEdges() }, { lineWidth: 0 })
}
function recordDraft() {
  const store = draftStore(), owner = user.value, current = project.value
  if (!store || !owner || !current || page.value !== 'editor' || !editable.value || pendingDraft.value || saveConflict.value) return
  const raw = yamlDirty.value, yaml = raw ? yamlDraft.value : graphSnapshot()
  if (!raw && yaml === draftBaseline.value) { removeDraft(store, owner.id, current.id); return }
  return saveDraft(store, owner.id, current.id, { yaml, baseRevision: expectedRevisionOverride.value ?? current.revision, savedAt: Date.now(), raw })
}
const scheduleDraft = () => { stopDraftTimer(); draftTimer = window.setTimeout(() => { draftTimer = 0; recordDraft() }, 800) }
function flushEditorDraft() {
  if (page.value !== 'editor' || (!yamlDirty.value && yamlDraft.value === draftBaseline.value)) return
  stopDraftTimer()
  return recordDraft()
}
onMounted(() => window.addEventListener('pagehide', flushEditorDraft))
onUnmounted(() => window.removeEventListener('pagehide', flushEditorDraft))

function restoreDraftState(keepClipboard = false) {
  const store = draftStore(), owner = user.value, current = project.value
  if (keepClipboard) { editHistory.reset(); startGesture() }
  else resetEditing()
  syncFromGraph()
  editHistory.record(diagram.value)
  draftBaseline.value = graphSnapshot(); saveConflict.value = null; expectedRevisionOverride.value = null; pendingDraft.value = null
  if (!store || !owner || !current || !editable.value) return
  const draft = loadDraft(store, owner.id, current.id)
  if (draft && (draft.raw || draft.yaml !== draftBaseline.value)) pendingDraft.value = draft
  else if (draft) removeDraft(store, owner.id, current.id)
}
function recoverDraft() {
  const draft = pendingDraft.value; if (!draft || !project.value) return
  let recovered: Diagram | null = null
  if (!draft.raw) try { recovered = readDiagram(draft.yaml) } catch { /* A damaged draft opens as text, to be fixed or downloaded. */ }
  if (!recovered) { yamlDraft.value = draft.yaml; yamlDirty.value = true; panel.value = 'yaml'; showInspector() }
  else { diagram.value = recovered; yamlDraft.value = draft.yaml; yamlDirty.value = false; graphFromDiagram() }
  // A draft based on an older revision must not silently overwrite newer server work: saving it
  // sends its original base revision, so both versions are combined from there (#100).
  expectedRevisionOverride.value = draft.baseRevision !== project.value.revision ? draft.baseRevision : null
  pendingDraft.value = null; notice.value = t('draftRecovered'); scheduleDraft()
}
function discardDraft() { const store = draftStore(); if (store && user.value && project.value) removeDraft(store, user.value.id, project.value.id); pendingDraft.value = null }
// YAML that was not applied can't be saved, so it doesn't consume the decision.
// It replaces only the revision that was shown. The base stays until the server accepts the save.
async function keepMineAfterConflict() {
  const conflict = saveConflict.value
  if (!conflict || yamlDirty.value) return
  saveConflict.value = null
  await submitRevision(conflict.revision)
}
async function loadServerAfterConflict() { if (saveConflict.value) await loadRemote(true) }
// The base revision stays, so the next save or synchronization compares everything again.
function cancelSync() { if (saveConflict.value?.optional) { saveConflict.value = null; scheduleDraft() } }
function downloadMineAfterConflict() {
  if (yamlDirty.value && project.value) return download(`${project.value.name}.yaml`, withoutAuthorLines(yamlDraft.value), 'text/yaml')
  syncFromGraph(); exportYaml()
}

// Revisions saved by others while this project is open (#99).
const remoteRevision = ref<RemoteRevision | null>(null), accessDenied = ref(false), syncedRevision = ref<number | null>(null)
const baseRevision = () => expectedRevisionOverride.value ?? project.value?.revision ?? 0
const boardChanged = () => editable.value && (yamlDirty.value || expectedRevisionOverride.value !== null || graphSnapshot() !== draftBaseline.value)
const newerRevision = computed(() => remoteRevision.value && !saveConflict.value && remoteRevision.value.revision > baseRevision() ? remoteRevision.value : null)
let boardPressed = false
function trackBoardPress(event: Event) {
  boardPressed = event.type === 'pointerdown' && event.target instanceof Element && !!board.value?.contains(event.target)
}
const pressEvents = ['pointerdown', 'pointerup', 'pointercancel']
onMounted(() => {
  for (const type of pressEvents) window.addEventListener(type, trackBoardPress, true)
  window.addEventListener('blur', trackBoardPress)
})
onUnmounted(() => {
  for (const type of pressEvents) window.removeEventListener(type, trackBoardPress, true)
  window.removeEventListener('blur', trackBoardPress)
})
// Several property fields only reach the diagram when they lose focus.
const typingProperty = () => editable.value && panel.value === 'properties' &&
  !!document.activeElement?.matches('#editor-inspector :is(input:not([type="checkbox"]), textarea)')
function boardState(): BoardState {
  if (busy.value || savingProject.value || boardPressed || addingBlocks.size) return 'busy'
  if (pendingDraft.value || saveConflict.value || boardChanged() || typingProperty()) return 'edited'
  // An undone edit can still have a stored draft until this timer removes it.
  return draftTimer ? 'busy' : 'clean'
}
// Replaces the board but keeps the viewport, the open panel, the selection and any unsaved settings.
// `combined` is own work already merged with `detail` (#100): it stays on the board as an unsaved draft.
function applyRevision(detail: ProjectItem, discard = false, combined?: Diagram) {
  const current = project.value
  if (!current) return
  const next = parseHardwareYaml(detail.yaml || '') as Diagram
  const held = discard ? null : pendingDraft.value
  if (discard) discardDraft()
  stopDraftTimer()
  if (detail.visibility !== current.visibility) shareUrl.value = embedCode.value = ''
  if (projectSettingsDirty.value) {
    const { visibility, sync_repository, sync_branch, settings_version } = current
    project.value = { ...detail, visibility, sync_repository, sync_branch, settings_version }
  } else {
    project.value = detail
    projectSettings.value = { visibility: detail.visibility, sync_repository: detail.sync_repository || '', sync_branch: detail.sync_branch || 'main' }
  }
  textPeople.value = detail.text_authors || {}
  const shown = combined || next, nodeIds = new Set(shown.nodes.map(node => node.id))
  const kept = new Set(getSelectedNodes.value.map(node => node.id).filter(id => nodeIds.has(id)))
  if (selectedNode.value && !nodeIds.has(selectedNode.value)) selectedNode.value = null
  if (selectedEdge.value && !shown.edges.some(edge => edge.id === selectedEdge.value)) selectedEdge.value = null
  if (!kept.size) nodesSelectionActive.value = false
  diagram.value = next
  yamlDirty.value = false; yamlError.value = ''; saveFailed.value = false
  graphFromDiagram(false, kept)
  restoreDraftState(true)
  if (combined) {
    // The baseline is already the server version. The previous draft is replaced, never removed first.
    pendingDraft.value = null
    diagram.value = combined
    graphFromDiagram(false, kept)
    syncFromGraph()
    editHistory.reset()
    editHistory.record(diagram.value)
    recordDraft()
  }
  for (const edge of flowEdges.value) if (edge.id === selectedEdge.value) Object.assign(edge, { selected: true, zIndex: 1001 })
  if (held && !pendingDraft.value && editable.value && (held.raw || held.yaml !== draftBaseline.value)) pendingDraft.value = held
  remoteRevision.value = null
  syncedRevision.value = detail.revision
  void loadLatestVersions()
  void loadProjectIcons(detail.id)
  // The history list is secondary: opening its panel loads it again.
  revisionPages.refresh().catch(() => {})
}
async function loadRemote(discard: boolean) {
  const id = project.value?.id, context = editorContext
  if (!id) return
  const content = () => yamlDirty.value + yamlDraft.value + graphSnapshot()
  await run(async () => {
    const before = content(), detail: ProjectItem = await api('/projects/' + id)
    if (context !== editorContext || project.value?.id !== id) return
    // Nothing is discarded until the new version is here, including edits made meanwhile.
    if (content() !== before) throw new Error(revisionLabels[lang.value].changed)
    applyRevision(detail, discard)
    board.value?.focus({ preventScroll: true })
  })
}
async function syncRevision() {
  const remote = newerRevision.value
  if (!remote || busy.value || savingProject.value) return
  if (pendingDraft.value) { errorMessage.value = revisionLabels[lang.value].draftFirst; return }
  if (!boardChanged()) return loadRemote(false)
  syncFromGraph()
  stopDraftTimer()
  recordDraft()
  // Text that was not applied yet is not a diagram to compare.
  if (yamlDirty.value) { saveConflict.value = { revision: remote.revision, optional: true }; return }
  await combineRevision()
}
// Requests shared by synchronizing and saving. The latest permission decides, not the one on screen.
function mergeSources(id: string, context: number) {
  return {
    latest: async (): Promise<ProjectItem> => {
      const detail: ProjectItem = await api('/projects/' + id)
      if (!detail.permissions?.canEdit) throw Object.assign(new Error(mergeLabels[lang.value].readonly), { status: 403 })
      return detail
    },
    revision: (revision: number): Promise<string> => api(`/projects/${id}/revisions/${revision}`, 'GET', undefined, true),
    validate: (yaml: string) => api('/validate', 'POST', { kind: 'project', projectId: id, yaml }),
    active: () => context === editorContext && project.value?.id === id,
  }
}
function showConflict({ revision, reason, conflicts, message }: Rejected) {
  stopDraftTimer()
  recordDraft()
  saveConflict.value = { revision, reason, conflicts, message, optional: true }
}
// Synchronizing leaves the combination on the board as a draft to review; only saving writes it (#100).
async function combineRevision() {
  const id = project.value?.id, context = editorContext, yaml = yamlDraft.value
  if (!id) return
  await run(async () => {
    const result = await combineRevisions<ProjectItem>({ yaml, baseRevision: baseRevision(), ...mergeSources(id, context) })
    if (!result) return
    // Edits made during the download are not part of the combination, so it is not applied over them.
    if (yamlDirty.value || boardPressed || typingProperty() || graphSnapshot() !== yaml) throw new Error(revisionLabels[lang.value].changed)
    if (result.status === 'conflict') return showConflict(result)
    if (result.status === 'same') applyRevision(result.remote, true)
    else applyRevision(result.remote, false, result.document)
    notice.value = mergeText(result.status === 'same' ? 'same' : 'combined', lang.value, { remote: result.remote.revision })
    board.value?.focus({ preventScroll: true })
  })
  await resolveConflict()
}
// Shows a document that includes the submitted one, plus whatever was edited during the request.
// When that is not possible, the board keeps its own base revision and can be synchronized later.
function adoptSaved(detail: ProjectItem, submitted: string) {
  if (yamlDirty.value || boardPressed || typingProperty()) return false
  syncFromGraph()
  if (yamlDraft.value === submitted) { applyRevision(detail, true); return true }
  const later = mergeDiagrams(readDiagram(submitted), readDiagram(yamlDraft.value), readDiagram(detail.yaml || ''))
  if (later.conflicts.length) return false
  applyRevision(detail, false, later.document)
  return true
}
// Decisions about what could not be combined (#101). They stay while the project is open, so closing the
// view, editing again or a newer revision only asks about what changed. The board and its draft are not
// touched until the result is confirmed.
const resolution = shallowRef<Resolution<ProjectItem> | null>(null), resolving = ref(false)
const resolutionNotice = ref(''), resolutionRefused = ref('')
function closeResolution() { resolving.value = false }
function decideConflict(key: string, side?: Side) {
  if (!resolution.value || busy.value) return
  resolution.value = decide(resolution.value, key, side)
  // The refusal was about the previous result.
  resolutionRefused.value = ''
}
function resetResolution() { closeResolution(); resolution.value = null; resolutionNotice.value = resolutionRefused.value = '' }
watch([page, () => project.value?.id, () => user.value?.id], resetResolution, { flush: 'sync' })
// Every way of leaving the conflict also closes the view.
watch(saveConflict, conflict => { if (!conflict) closeResolution() }, { flush: 'sync' })
function resolutionSources(id: string, context: number, yaml: string, base: number) {
  return {
    yaml, baseRevision: base, ...mergeSources(id, context),
    author: async (revision: number): Promise<string | null> => {
      const item = (await api(`/projects/${id}/revisions/page?limit=1`)).items[0]
      return item?.revision === revision ? item.author : null
    },
  }
}
function showResolution(next: Prepared<ProjectItem> | Rejected, moved = false) {
  resolutionRefused.value = ''
  if (next.status === 'conflict') { resolution.value = null; closeResolution(); return showConflict(next) }
  resolution.value = next.resolution
  const { revision } = next.resolution.server
  resolutionNotice.value = moved ? resolutionText('moved', lang.value, { revision, kept: next.kept, dropped: next.dropped }) : ''
  if (saveConflict.value) saveConflict.value = { ...saveConflict.value, revision }
  resolving.value = true
}
// Compares again when the board or the known revision changed since the last time it was open.
async function openResolution() {
  const id = project.value?.id, context = editorContext
  if (!id || !saveConflict.value || yamlDirty.value || busy.value) return
  syncFromGraph()
  const yaml = yamlDraft.value, base = baseRevision(), previous = resolution.value
  const known = Math.max(saveConflict.value.revision, remoteRevision.value?.revision ?? 0)
  if (previous && previous.yaml === yaml && previous.baseRevision === base && previous.server.revision >= known) {
    errorMessage.value = ''
    resolving.value = true
    return
  }
  await run(async () => {
    const next = await prepareResolution<ProjectItem>(resolutionSources(id, context, yaml, base), previous)
    if (!next || !saveConflict.value) return
    if (yamlDirty.value || graphSnapshot() !== yaml) throw new Error(revisionLabels[lang.value].changed)
    showResolution(next)
  })
}
async function resolveConflict() {
  if (['conflicts', 'rules'].includes(saveConflict.value?.reason || '')) await openResolution()
}
async function locateConflict(target: Target) {
  closeResolution()
  if ('node' in target) return locateVoltage({ node: target.node, id: target.port || '' })
  const edge = findEdge(target.edge)
  if (!edge) return
  clearSelection()
  addSelectedEdges([edge])
  selectedEdge.value = edge.id
  if (smallScreen.value) closePanels()
  await nextTick()
  void fitView({ nodes: [edge.source, edge.target], padding: 0.35, maxZoom: 1 })
  board.value?.focus({ preventScroll: true })
}
// `save` writes one revision. Otherwise the checked result goes to the board as an unsaved draft.
async function confirmResolution(save: boolean) {
  const current = resolution.value, id = project.value?.id, context = editorContext
  if (!current || !id || !saveConflict.value || busy.value) return
  const summary = changeSummary.value
  let saved = false
  resolutionNotice.value = resolutionRefused.value = ''
  await run(async () => {
    // What was compared must still be what is on the board.
    if (yamlDirty.value || graphSnapshot() !== current.yaml) throw new Error(revisionLabels[lang.value].changed)
    savingProject.value = save
    try {
      const result = await finishResolution<ProjectItem, any>(resolutionSources(id, context, current.yaml, current.baseRevision), current, save
        ? (yaml, expectedRevision) => api('/projects/' + id, 'PUT', { yaml, expectedRevision, summary: summary.trim() || undefined }) : undefined)
      if (!result || result.status === 'pending') return
      if (result.status === 'refused') { resolutionRefused.value = result.message; return }
      if (result.status === 'moved') return showResolution(result.next, true)
      const { remote } = result
      let shown = true, revision = remote.revision
      if (result.status === 'saved') {
        saved = true
        const stored = parseHardwareYaml(result.yaml) as Diagram
        const yaml = applyTextAuthors(stored.nodes, result.saved.annotation_authors) ? YAML.stringify(stored, { lineWidth: 0 }) : result.yaml
        revision = result.saved.revision
        if (changeSummary.value === summary) changeSummary.value = ''
        saveConflict.value = null
        shown = adoptSaved({ ...remote, name: stored.name, revision, yaml, text_authors: { ...remote.text_authors, ...result.saved.text_authors } }, current.yaml)
      } else {
        if (yamlDirty.value || graphSnapshot() !== current.yaml) throw new Error(revisionLabels[lang.value].changed)
        if (result.status === 'same') applyRevision(remote, true)
        else applyRevision(remote, false, result.document)
      }
      resetResolution()
      if (!shown) remoteRevision.value = { revision, author: null }
      notice.value = shown ? resolutionText(result.status === 'saved' ? 'saved' : result.status === 'same' ? 'same' : 'reviewed', lang.value, { revision })
        : mergeText('later', lang.value, { revision })
      stopDraftTimer()
      recordDraft()
      // The board can't take the focus until the view is gone.
      await nextTick()
      board.value?.focus({ preventScroll: true })
    } finally {
      if (context === editorContext) savingProject.value = false
    }
    if (saved) {
      await loadRevisions()
      await loadBasics()
    }
  })
}
// Without access, a board with nothing of its own closes; own work stays available to download.
function revisionDenied() {
  const state = boardState()
  if (state === 'busy') return
  if (state === 'edited') { accessDenied.value = true; return }
  page.value = 'projects'; project.value = null
  errorMessage.value = noticeLabels[lang.value].unavailable
  loadBasics().catch(() => {})
}
let stopRevisionSync: (() => void) | undefined
watch(() => page.value === 'editor' && user.value && project.value ? project.value.id + ':' + actorKey() : '', key => {
  stopRevisionSync?.()
  stopRevisionSync = undefined
  remoteRevision.value = null; accessDenied.value = false; syncedRevision.value = null
  if (!key) return
  const path = '/projects/' + project.value!.id
  stopRevisionSync = startRevisionSync<ProjectItem>({
    latest: async signal => {
      const item = (await api(path + '/revisions/page?limit=1', 'GET', undefined, false, signal)).items[0]
      return item && { revision: item.revision, author: item.author }
    },
    load: signal => api(path, 'GET', undefined, false, signal),
    base: baseRevision, state: boardState, apply: detail => applyRevision(detail), denied: revisionDenied,
    announce: remote => { remoteRevision.value = remote; accessDenied.value = false },
  })
}, { flush: 'sync' })
onUnmounted(() => stopRevisionSync?.())
watch([flowNodes, flowEdges, yamlDraft, yamlDirty, () => diagram.value.name], scheduleDraft, { deep: true })
const revisionPages = usePagedList<Revision>(path => api(path), () => `/projects/${project.value!.id}/revisions/page`, item => String(item.revision))
const revisions = revisionPages.items, revisionsCursor = revisionPages.cursor, revisionsLoading = revisionPages.loading
const diffText = ref(''), compareFrom = ref<number | null>(null), compareTo = ref<number | null>(null)
watch(() => project.value?.id, () => { projectIconGeneration++; projectIcons.value = {}; settingsHistoryPages.reset(); projectSyncJobs.value = []; revisionPages.reset(); diffText.value = ''; compareFrom.value = null; compareTo.value = null }, { flush: 'sync' })
let blockSelectionGeneration = 0
const pendingSchematic = ref<File>()
const sharedSchematicToken = new URLSearchParams(window.location.search).get('share')
const blockSelection = ref<LibraryItem | null>(null), blockDraft = ref(''), blockSummary = ref('')
const blockVersionPages = usePagedList<Revision>(path => api(path), () => `/blocks/${blockSelection.value!.id}/versions/page`, item => String(item.version))
const blockVersions = blockVersionPages.items, blockVersionsCursor = blockVersionPages.cursor, blockVersionsLoading = blockVersionPages.loading
const blockCompareFrom = ref<number | null>(null), blockCompareTo = ref<number | null>(null), blockDiffText = ref('')
watch(() => blockSelection.value?.id, () => { blockVersionPages.reset(); blockDiffText.value = ''; blockCompareFrom.value = null; blockCompareTo.value = null }, { flush: 'sync' })
const newProjectName = ref(''), showNewProject = ref(false), showNewBlock = ref(false)
const newBlockScope = ref<'personal' | 'catalog'>('personal'), newCategoryScope = ref<'personal' | 'catalog'>('personal')
const importInput = ref<HTMLInputElement | null>(null)
const galleryStorageVersion = ref(0)
const gallery = usePagedList<GalleryImage>(path => api(path), () => collectionPath('images', imageFilters.value), item => item.id)
const galleryImages = gallery.items, galleryCursor = gallery.cursor, galleryLoading = gallery.loading
const {
  screenToFlowCoordinate, fitView, zoomIn, zoomOut, zoomTo, removeSelectedElements, removeSelectedEdges,
  addSelectedEdges, findEdge, getSelectedNodes, getSelectedEdges, getNodes, getEdges,
  addSelectedElements, nodesSelectionActive, multiSelectionActive, updateNode, onNodesChange, applyNodeChanges, userSelectionRect, findNode, updateNodeInternals,
} = useVueFlow()
const selectionModifiers = ['Shift', /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? 'Meta' : 'Control']
const panning = ref(false)
const saveMenu = ref<HTMLDetailsElement>()
const exportMenu = ref<HTMLDetailsElement>()
function closeMenus() {
  if (exportMenu.value) exportMenu.value.open = false
  if (saveMenu.value) saveMenu.value.open = false
}
function dismissMenus(event: Event) {
  for (const menu of [saveMenu.value, exportMenu.value]) {
    if (menu?.open && !menu.contains(event.target as Node)) menu.open = false
  }
}
onMounted(() => {
  document.addEventListener('pointerdown', dismissMenus)
  document.addEventListener('focusin', dismissMenus)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', dismissMenus)
  document.removeEventListener('focusin', dismissMenus)
})
function togglePalette() {
  paletteCollapsed.value = !paletteCollapsed.value
  if (smallScreen.value) inspectorCollapsed.value = true
}
function showInspector() {
  if (smallScreen.value) paletteCollapsed.value = true
  inspectorCollapsed.value = false
}
function closePanels() {
  paletteCollapsed.value = inspectorCollapsed.value = true
}
watch(smallScreen, closePanels)
// Mirror selection synchronously so Vue Flow includes group members at drag start.
onNodesChange(changes => {
  if (page.value !== 'editor' || userSelectionRect.value) return
  const groups = new Map<string, boolean>()
  for (const change of changes) {
    if (change.type !== 'select') continue
    const group = findNode(change.id)?.data.groupId
    if (group) groups.set(group, change.selected || groups.get(group) || false)
  }
  if (!groups.size) return
  applyNodeChanges(getNodes.value.filter(n => groups.has(n.data.groupId)).map(n => ({
    type: 'select', id: n.id, selected: groups.get(n.data.groupId)!,
  })))
  finishSelection()
})
function finishAreaSelection() {
  const groups = new Set(getSelectedNodes.value.map(n => n.data.groupId).filter(Boolean))
  if (groups.size) applyNodeChanges(getNodes.value.filter(n => groups.has(n.data.groupId)).map(n => ({
    type: 'select', id: n.id, selected: true,
  })))
  // Vue Flow also selects every incident edge, including those outside the box.
  // Copy and delete already derive connections from the final set of blocks.
  removeSelectedEdges(getSelectedEdges.value)
  finishSelection()
}
function finishSelection() {
  // Vue Flow applies selection changes after the pointer handler.
  nextTick(() => {
    const nodes = getSelectedNodes.value, edges = getSelectedEdges.value
    selectedNode.value = nodes.length === 1 ? nodes[0].id : null
    selectedEdge.value = !nodes.length && edges.length === 1 ? edges[0].id : null
    if (nodes.length + edges.length) board.value?.focus({ preventScroll: true })
  })
}
function inspectSelection(id: string, kind: 'node' | 'edge') {
  if (multiSelectionActive.value || (kind === 'node' && getSelectedNodes.value.length > 1)) {
    finishSelection()
    return
  }
  selectedNode.value = kind === 'node' ? id : null
  selectedEdge.value = kind === 'edge' ? id : null
  panel.value = 'properties'
  if (!smallScreen.value) showInspector()
}
const lang = computed(() => user.value?.language || publicLanguage.value)
const t = (key: string) => (messages[lang.value] as Record<string, string>)[key] || key
const editable = computed(() => (user.value?.role === 'dev' || user.value?.role === 'Admin') && (page.value !== 'editor' || project.value?.permissions?.canEdit === true))
const admin = computed(() => user.value?.role === 'Admin')
const accountEditable = computed(() => user.value?.role === 'dev' || user.value?.role === 'Admin')
const libraryEditable = computed(() => editable.value && (showNewBlock.value || blockSelection.value?.permissions?.canEdit === true))
const categoryCreationRoots = computed(() => rootCategories.value.filter(c => (c.owner_id || null) === (newCategoryScope.value === 'catalog' ? null : user.value?.id)))
const blockCategoryRoots = computed(() => rootCategories.value.filter(c => !c.owner_id || c.owner_id === (showNewBlock.value ? (newBlockScope.value === 'personal' ? user.value?.id : null) : blockSelection.value?.owner_id)))
watch(newCategoryScope, () => { newCategoryParent.value = '' })
watch(() => user.value ? user.value.id + ':' + user.value.role : '', () => {
  newCategoryScope.value = user.value?.role === 'Admin' ? 'catalog' : 'personal'
  projectScope.value = 'mine'
  projectFilters.value = emptyCollectionFilters(); imageFilters.value = emptyCollectionFilters()
  gallery.reset(); userPages.reset(); projectPages.reset(); blockCatalog.reset(); categoryContext.reset(); projectIconGeneration++; projectIcons.value = {}; blockSelectionGeneration++; settingsHistoryPages.reset(); projectSyncJobs.value = []; revisionPages.reset(); diffText.value = ''; compareFrom.value = null; compareTo.value = null
  pendingSchematic.value = undefined; blockSelection.value = null; blockDraft.value = ''; blockVersionPages.reset(); blockDiffText.value = ''; showNewBlock.value = false
  newCategoryName.value = ''; newCategoryParent.value = ''; categoryEdits.value = {}; categoryIconEdits.value = {}
  if (user.value) void blockCatalog.load()
}, { flush: 'sync' })
// A new project, account or permission starts from an empty team (#94).
const teamKey = computed(() => [project.value?.id, user.value?.id, user.value?.role, project.value?.permissions?.role].join(':'))
const projectOwner = computed(() => !!project.value && (admin.value || project.value.created_by === user.value?.id))
const projectSettingsDirty = computed(() => !!project.value && (projectSettings.value.visibility !== project.value.visibility || projectSettings.value.sync_repository !== (project.value.sync_repository || '') || projectSettings.value.sync_branch !== (project.value.sync_branch || 'main')))
const selected = computed(() => diagram.value.nodes.find(n => n.id === selectedNode.value) || null)
const activeCategories = computed(() => categories.value.filter(category => !category.deleted_at))
const rootCategories = computed(() => activeCategories.value.filter(category => !category.parent_id))
const childCategories = (slug: string) => { const root = rootCategories.value.find(category => category.slug === slug); return root ? activeCategories.value.filter(category => category.parent_id === root.id) : [] }
const nodeLinkLabel = ref(''), nodeLinkUrl = ref(''), libraryLinkLabel = ref(''), libraryLinkUrl = ref('')

async function api(path: string, method = 'GET', body?: unknown, raw = false, signal?: AbortSignal): Promise<any> {
  const res = await sessionRequest('/api' + path, { method, signal, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}))
    if (res.status === 429) throw new Error(t('rateLimitWait').replace('{seconds}', res.headers.get('Retry-After') || '60'))
    throw Object.assign(new Error(payload.code?.startsWith('GITHUB_') || payload.error?.startsWith('GITHUB_') ? githubMessage(payload.code || payload.error, lang.value) : payload.error || (res.status === 409 ? t('conflict') : `HTTP ${res.status}`)), { status: res.status })
  }
  return raw ? res.text() : res.json()
}
async function run(fn: () => Promise<void>) {
  busy.value = true; errorMessage.value = ''; notice.value = ''
  try { await fn() } catch (e: unknown) { errorMessage.value = errorText(e) } finally { busy.value = false }
}
function errorText(error: unknown) { return error instanceof Error ? error.message : String(error) }
const actorKey = () => user.value ? user.value.id + ':' + user.value.role : ''
let editorContext = 0
const addingBlocks = new Map<string, number>()
watch([page, () => project.value?.id, actorKey], () => {
  editorContext++
  closePanels()
  addingBlocks.clear()
  resetEditing()
}, { flush: 'sync' })

function catalogCategorySlugs(row: CatalogBlockItem) {
  return [row.category, row.subcategory].filter((slug): slug is string =>
    typeof slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && new TextEncoder().encode(slug).length <= 256)
}

function blockCategorySlugs(yaml: string): string[] {
  try { const block = parseHardwareYaml(yaml); return [block?.category, block?.subcategory].filter(value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && new TextEncoder().encode(value).length <= 256) } catch { return [] }
}
async function resolveLoadedCategories(extra: string[] = []) {
  await categoryContext.ensure([...categoryContext.pages.items.value.map(row => row.slug), ...blocks.value.flatMap(catalogCategorySlugs), ...extra])
}
async function loadBasics() {
  const actor = actorKey(), retained = categories.value.find(row => row.id === newCategoryParent.value)?.slug
  const selectedSlugs = blockCategorySlugs(blockDraft.value)
  categoryContext.reset(); categoryEdits.value = {}; categoryIconEdits.value = {}
  await Promise.all([projectPages.first(), categoryContext.pages.first()])
  if (actor !== actorKey()) return
  await resolveLoadedCategories([...(retained ? [retained] : []), ...selectedSlugs])
  if (actor !== actorKey()) return
  if (!rootCategories.value.some(category => category.id === newCategoryParent.value)) newCategoryParent.value = ''
}
async function moreCategories() {
  if (busy.value || categoriesLoading.value) return
  const actor = actorKey(); errorMessage.value = ''
  try { await categoryContext.pages.more(); if (actor === actorKey()) await resolveLoadedCategories() } catch (e) { if (actor === actorKey()) errorMessage.value = errorText(e) }
}
async function loadProjectIcons(id: string) {
  const actor = actorKey(), generation = ++projectIconGeneration, revision = project.value?.revision
  try { const icons = await api(`/projects/${id}/category-icons?baseRevision=${revision}`); if (generation === projectIconGeneration && actor === actorKey() && project.value?.id === id) projectIcons.value = icons }
  catch (e) { if (generation === projectIconGeneration && actor === actorKey() && project.value?.id === id) errorMessage.value = errorText(e) }
}
async function moreProjects() {
  if (busy.value || projectsLoading.value) return
  errorMessage.value = ''; notice.value = ''
  try { await projectPages.more() } catch (e) { if (page.value === 'projects') errorMessage.value = errorText(e) }
}
function switchProjects(scope: ProjectScope) {
  if (busy.value || scope === projectScope.value) return
  projectScope.value = scope
  showGuide.value = false
  void applyCollectionFilters('projects', projectFilters.value)
}
async function applyCollectionFilters(kind: 'projects' | 'images', filters: CollectionFilters) {
  if (busy.value) return
  if (kind === 'projects') projectFilters.value = filters
  else imageFilters.value = filters
  errorMessage.value = ''
  const actor = actorKey()
  try { await (kind === 'projects' ? projectPages : gallery).first() }
  catch (e) { if (actor === actorKey()) errorMessage.value = errorText(e) }
}
function sortCollectionBy(kind: 'projects' | 'images', field: CollectionSortField) {
  if (busy.value || (kind === 'projects' ? projectsLoading.value : galleryLoading.value)) return
  const filters = kind === 'projects' ? projectFilters.value : imageFilters.value
  void applyCollectionFilters(kind, sortCollection(filters, field))
}
const collectionDate = (value: string) => new Date(value).toLocaleString(lang.value)
async function toggleProjectFavorite(item: ProjectListItem) {
  if (busy.value || projectsLoading.value) return
  const actor = actorKey()
  await run(async () => {
    await api(`/projects/${item.id}/favorite`, 'PUT', { favorite: !item.favorite })
    if (actor === actorKey()) await projectPages.refresh()
  })
}
async function acceptSignIn(value: User) { user.value = value; mfaChallenge.value = undefined; loginPassword.value = ''; await loadBasics(); page.value = 'projects'; return openLinkedProject() }
async function completeMfaSignIn(value: User) { await run(async () => { await (external.value ? acceptExternal(value) : acceptSignIn(value)) }) }
async function acceptExternal(value: User) {
  const target = accessTarget.value
  accessTarget.value = null
  try {
    const linked = await acceptSignIn(value)
    if (target && !linked) await restoreEditor(value.id, target)
  } finally { external.value = undefined }
}
function openExternal(entry: ExternalEntry) {
  const flow: ExternalFlow = createExternalFlow(entry, async result => {
    if (external.value !== flow) return
    if ('mfaRequired' in result) mfaChallenge.value = result
    else await run(() => acceptExternal(result))
  })
  mfaChallenge.value = undefined; recoveryOpen.value = false; registrationOpen.value = false
  notice.value = ''; errorMessage.value = ''
  external.value = flow
  void flow.callback()
}
// The verification link can also be pasted into a tab that already shows Sugar.
function onExternalHash() {
  const entry = takeExternalProof(window.location, window.history)
  if (entry && !user.value) openExternal(entry)
}
onMounted(() => window.addEventListener('hashchange', onExternalHash))
onUnmounted(() => window.removeEventListener('hashchange', onExternalHash))
async function signIn() {
  if (busy.value) return
  await run(async () => {
    const result = await api('/login', 'POST', { email: loginEmail.value, password: loginPassword.value })
    loginPassword.value = ''
    if (result.mfaRequired) { mfaChallenge.value = result; return }
    await acceptSignIn(result)
  })
}
function endSession() { accessTarget.value = null; external.value = undefined; mfaChallenge.value = undefined; user.value = null; project.value = null; projectPages.reset(); blockCatalog.reset(); categoryContext.reset(); gallery.reset(); userPages.reset(); page.value = 'projects'; loginPassword.value = '' }
function handleSessionExpired() { if (user.value) expireSession() }
function expireSession() {
  const message = t('sessionExpiredDrafts')
  const target = page.value === 'editor' ? returnTarget({ owner: user.value?.id, id: project.value?.id }) : null
  stopDraftTimer(); recordDraft(); endSession()
  accessTarget.value = target; notice.value = message
}
// Keyboard selection (Tab + Enter) reaches the inspector the same way a click does (#28).
function onCanvasSelect(changes: SelectionChange[], kind: 'node' | 'edge') {
  const id = selectedId(changes)
  if (!id) return
  if (kind === 'node' && selectedNode.value !== id) { selectedNode.value = id; selectedEdge.value = null; panel.value = 'properties' }
  if (kind === 'edge' && selectedEdge.value !== id) { selectedEdge.value = id; selectedNode.value = null; panel.value = 'properties' }
}
function focusMain() { document.getElementById('main-content')?.focus() }
function accountClosed() { const message = t('accountClosedNotice'); clearDraftsForUser(); endSession(); notice.value = message }
function clearDraftsForUser() { const store = draftStore(); if (store && user.value) clearUserDrafts(store, user.value.id) }
// Explicit sign-out and account closure remove this user's drafts; an expired session keeps them.
async function signOut() { await run(async () => { await api('/logout', 'POST'); clearDraftsForUser(); endSession() }) }
async function updatePreference(field: 'language' | 'theme', value: string) { if (!user.value) return; await run(async () => { await api('/me', 'PATCH', { [field]: value }); if (user.value) user.value = { ...user.value, [field]: value } as User }) }
async function changeOwnPassword(currentPassword: string, newPassword: string) {
  await run(async () => {
    await api('/me/password', 'POST', { currentPassword, newPassword })
    const message = t('passwordChangedSignIn')
    endSession()
    notice.value = message
  })
}

// Current library versions of the blocks in the open project (#33); unreadable blocks are omitted.
const latestVersions = ref<Record<string, number>>({})
async function loadLatestVersions() {
  const current = project.value?.id, ids = uniqueLibraryIds(diagram.value.nodes)
  latestVersions.value = {}
  if (!current || !ids.length) return
  try { const result = await api('/blocks/latest-versions', 'POST', { ids }); if (project.value?.id === current) latestVersions.value = result.versions || {} } catch { /* badges are advisory */ }
}
function graphFromDiagram(fit = true, selection = new Set<string>()) {
  const changedPorts = diagram.value.nodes.filter(node => {
    const previous: Block | undefined = findNode(node.id)?.data.block
    if (!previous) return false
    const ports = node.block.ports
    return previous.ports.length !== ports.length || ports.some((port, index) => {
      const old = previous.ports[index]
      return old.id !== port.id || old.direction !== port.direction || old.label !== port.label || old.protocol !== port.protocol
    })
  }).map(node => node.id)
  flowNodes.value = diagram.value.nodes.map(n => ({ id: n.id, selected: selection.has(n.id), type: n.annotation ? 'annotation' : 'hardware',
    draggable: n.positionLocked === true ? false : undefined,
    position: { ...n.position }, data: { annotation: n.annotation, groupId: n.groupId, locked: n.positionLocked === true, block: n.block, visibleProperties: n.visibleProperties, libraryId: n.libraryId, libraryVersion: n.libraryVersion } }))
  flowEdges.value = diagram.value.edges.map(e => ({ id: e.id, selected: false, source: e.source, target: e.target, sourceHandle: e.sourcePort, targetHandle: e.targetPort, type: 'routed', domAttributes: { tabindex: 0 }, animated: false, label: findProtocol(e), data: { route: e.route, editable: editable.value, labelColor: edgeLabelColor(), color: findEdgeColor(e), bidirectional: isBidirectionalEdge(e) } }))
  // Reordering handles can leave the node size unchanged, so ResizeObserver won't refresh their bounds.
  if (changedPorts.length) nextTick(() => updateNodeInternals(changedPorts))
  if (fit) setTimeout(() => fitView({ padding: 0.1, maxZoom: 1 }), 50)
}
function edgeLabelColor() { return (user.value?.theme || 'light') === 'light' ? '#111827' : '#F3F4F6' }
function safePortColor(value?: string) { return safeHexColor(value) }
function findEdgeColor(e: Diagram['edges'][number], doc: Diagram = diagram.value) { const source = doc.nodes.find(n => n.id === e.source)?.block.ports.find(p => p.id === e.sourcePort); const target = doc.nodes.find(n => n.id === e.target)?.block.ports.find(p => p.id === e.targetPort); return safePortColor(source?.color) || safePortColor(target?.color) || ((user.value?.theme || 'light') === 'light' ? '#1D4ED8' : '#60A5FA') }
function isBidirectionalEdge(e: Diagram['edges'][number], doc: Diagram = diagram.value) { return bothPortsBidirectional(e, doc) }
watch(() => user.value?.theme, () => { for (const edge of flowEdges.value) { const saved = diagram.value.edges.find(e => e.id === edge.id); if (saved && edge.data) Object.assign(edge.data, { color: findEdgeColor(saved), labelColor: edgeLabelColor() }) } })
function findProtocol(e: Diagram['edges'][number]) { return diagram.value.nodes.find(n => n.id === e.source)?.block.ports.find(p => p.id === e.sourcePort)?.protocol || '' }

function safeExternalUrl(value: unknown) { if (typeof value !== 'string' || value.length > 2048) return ''; try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.href : '' } catch { return '' } }
const selectedProperties = computed(() => blockProperties(selected.value?.block.properties))
const canChangeVisibility = computed(() => editable.value && !busy.value && !yamlDirty.value && !pendingDraft.value && !saveConflict.value)
function toggleProperty(key: string, checked: boolean) {
  const node = selected.value
  if (!node || !canChangeVisibility.value) return
  const keys = selectedProperties.value.map(([name]) => name)
    .filter(name => name === key ? checked : node.visibleProperties?.includes(name))
  if (keys.length) node.visibleProperties = keys
  else delete node.visibleProperties
  const flow = flowNodes.value.find(n => n.id === node.id)
  if (flow) flow.data.visibleProperties = node.visibleProperties
  syncFromGraph()
}
function propertyLinks(properties?: Record<string, unknown>) {
  const links: { index: number; label: string; url: string }[] = []
  if (typeof properties?.url === 'string') links.push({ index: -1, label: 'datasheet', url: properties.url })
  if (Array.isArray(properties?.urls)) properties.urls.forEach((entry, index) => {
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const [label, url] = Object.entries(entry)[0] || []
      if (label && typeof url === 'string') links.push({ index, label, url })
    }
  })
  return links
}
function libraryProperties(yaml: string): Record<string, unknown> { try { return (parseHardwareYaml(yaml) as Block)?.properties || {} } catch { return {} } }
function libraryColor(yaml: string) { try { return safeHexColor((parseHardwareYaml(yaml) as Block)?.color) } catch { return undefined } }
function editPropertiesLink(properties: Record<string, unknown> | undefined, index: number, label: string, url: string, remove = false) {
  const next = { ...properties }
  const links = Array.isArray(next.urls) ? [...next.urls] : []
  if (!remove && (!label.trim() || label.trim().length > 100 || !safeExternalUrl(url.trim()))) throw new Error(t('invalidPropertyLink'))
  if (index === -1) {
    delete next.url
    if (!remove) links.unshift({ [label.trim()]: url.trim() })
  } else if (remove) links.splice(index, 1)
  else if (index >= links.length) links.push({ [label.trim()]: url.trim() })
  else links[index] = { [label.trim()]: url.trim() }
  if (links.length) next.urls = links
  else delete next.urls
  return next
}
function safeImage(value?: string) { return typeof value === 'string' && (value.startsWith('https://') || /^\/api\/images\/[0-9a-f-]{36}\/content$/.test(value)) ? value : '' }
const blockSchematic = computed(() => {
  try { return schematicDownloadUrl((parseHardwareYaml(blockDraft.value) as Block)?.design_block_kicad) }
  catch { return '' }
})
function selectSchematic(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !libraryEditable.value) return
  if (!/\.kicad_sch$/i.test(file.name) || file.size < 1 || file.size > schematicMaxBytes) {
    errorMessage.value = t('schematicInvalid')
    return
  }
  pendingSchematic.value = file
  errorMessage.value = ''
}
async function removeSchematic() {
  await run(async () => {
    const block = parseHardwareYaml(blockDraft.value) as Block
    delete block.design_block_kicad
    pendingSchematic.value = undefined
    blockDraft.value = YAML.stringify(block, { lineWidth: 0 })
  })
}
function readPendingSchematic(file: File) {
  return new Promise<{ name: string; data: string }>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(',')[1] || '' })
    reader.onerror = () => reject(new Error(t('schematicReadFailed')))
    reader.readAsDataURL(file)
  })
}
function imageFromYaml(yaml: string) { try { return safeImage((parseHardwareYaml(yaml) as Block)?.image) } catch { return '' } }
function applyBlockImage(value: string) { const parsed = parseHardwareYaml(blockDraft.value) as Block; if (!parsed || typeof parsed !== 'object') throw new Error(t('invalid')); parsed.image = value; blockDraft.value = YAML.stringify(parsed, { lineWidth: 0 }) }
async function setBlockImage(value: string) { await run(async () => applyBlockImage(value)) }
function applyBlockColor(value: string) { const parsed = parseHardwareYaml(blockDraft.value) as Block; if (!parsed || typeof parsed !== 'object') throw new Error(t('invalid')); if (value && !safeHexColor(value)) throw new Error(t('invalidBlockColor')); if (value) parsed.color = value; else delete parsed.color; blockDraft.value = YAML.stringify(parsed, { lineWidth: 0 }) }
async function setBlockColor(value: string) { await run(async () => applyBlockColor(value)) }
function applyBlockNotes(value: string) { const parsed = parseHardwareYaml(blockDraft.value) as Block; if (!parsed || typeof parsed !== 'object') throw new Error(t('invalid')); parsed.properties = { ...(parsed.properties || {}), notes: value }; blockDraft.value = YAML.stringify(parsed, { lineWidth: 0 }) }
async function setBlockNotes(value: string) { await run(async () => applyBlockNotes(value)) }
async function openGallery() { const owner = user.value?.id; await run(async () => { await gallery.first(); if (user.value?.id === owner) page.value = 'gallery' }) }
async function moreGallery() {
  if (busy.value || galleryLoading.value) return
  errorMessage.value = ''; notice.value = ''
  try { await gallery.more() } catch (e) { if (page.value === 'gallery') errorMessage.value = errorText(e) }
}
async function storeGalleryImage(file: File, scope: GalleryImage['scope']): Promise<GalleryImage> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1_000_000) throw new Error(t('imageLimit'))
  const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = () => reject(new Error(t('imageLimit'))); reader.readAsDataURL(file) })
  const item = await api('/images', 'POST', { name: file.name, mime: file.type, scope, data })
  galleryStorageVersion.value++
  return item
}
async function uploadGalleryImage(file: File, scope: GalleryImage['scope']) {
  if (!accountEditable.value || busy.value || (scope === 'catalog' && !admin.value)) return
  await run(async () => {
    await storeGalleryImage(file, scope)
    await gallery.first(); notice.value = t('imageUploaded')
  })
}
async function deleteGalleryImage(id: string) { if (!accountEditable.value || !confirm(t('deleteImageConfirm'))) return; await run(async () => { await api('/images/' + id, 'DELETE'); await gallery.first(); galleryStorageVersion.value++ }) }
function syncFromGraph() {
  if (!project.value) return
  const positions = new Map(flowNodes.value.map(n => [n.id, n.position]))
  diagram.value.nodes = diagram.value.nodes.filter(n => positions.has(n.id)).map(n => ({ ...n, position: positions.get(n.id) || n.position }))
  diagram.value.edges = graphEdges()
  if (!yamlDirty.value) yamlDraft.value = YAML.stringify(diagram.value, { lineWidth: 0 })
}
watch(flowNodes, syncFromGraph, { deep: true })
watch(flowEdges, syncFromGraph, { deep: true })
// Keep selected route handles reachable when a leg runs along a block.
watch(selectedEdge, id => { for (const edge of flowEdges.value) edge.zIndex = edge.id === id ? 1001 : 0 })
async function openProject(id: string) {
  await run(() => loadEditor(id))
}
// Notices and their email links (#92). Access may have changed since the notice was written.
async function loadNoticeProject(id: string, basicsLoaded = false) {
  try { await loadEditor(id, basicsLoaded) } catch (error) {
    if (![403, 404].includes((error as { status?: number }).status || 0)) throw error
    throw new Error(noticeLabels[lang.value].unavailable)
  }
}
async function openNoticeProject(id: string) {
  if (busy.value) return
  const current = project.value
  const unsaved = page.value === 'editor' && editable.value && !!current && (yamlDirty.value || yamlDraft.value !== draftBaseline.value)
  // An older draft can survive a failed write, so check this save directly.
  if (unsaved && !flushEditorDraft() && !confirm(noticeLabels[lang.value].discard)) return
  await run(() => loadNoticeProject(id))
}
const linkedProject = ref(resumeNoticeLink(takeProjectLink(window.location, window.history), !!externalEntry && !linkReturn.value))
// Runs once the session is ready, so signing in first still leads to the linked project.
async function openLinkedProject() {
  const id = linkedProject.value
  linkedProject.value = ''
  resumeNoticeLink('', false)
  if (!id) return false
  try { await loadNoticeProject(id, true) } catch (error) { errorMessage.value = errorText(error) }
  return true
}
function onProjectLink() {
  const id = takeProjectLink(window.location, window.history)
  if (!id) return
  if (user.value) void openNoticeProject(id)
  else linkedProject.value = resumeNoticeLink(id, false)
}
onMounted(() => window.addEventListener('hashchange', onProjectLink))
onUnmounted(() => window.removeEventListener('hashchange', onProjectLink))
async function loadEditor(id: string, basicsLoaded = false) {
  const context = ++editorContext
  addingBlocks.clear()
  if (!basicsLoaded) await loadBasics()
  if (context !== editorContext || !user.value) return
  const detail = await api('/projects/' + id)
  if (context !== editorContext || !user.value) return
  project.value = detail
  textPeople.value = detail.text_authors || {}
  changeSummary.value = ''
  projectSettings.value = { visibility: project.value!.visibility, sync_repository: project.value!.sync_repository || '', sync_branch: project.value!.sync_branch || 'main' }
  shareUrl.value = ''; embedCode.value = ''
  diagram.value = parseHardwareYaml(project.value!.yaml || '') as Diagram
  yamlDraft.value = project.value!.yaml || ''; yamlDirty.value = false; yamlError.value = ''; selectedNode.value = null; selectedEdge.value = null; panel.value = 'properties'; page.value = 'editor'; graphFromDiagram(); restoreDraftState(); void loadLatestVersions(); await Promise.all([loadRevisions(), loadProjectIcons(id)])
}
async function openProjectWithSettings(id: string) { await openProject(id); if (project.value?.id === id) await openProjectSettings() }
async function openProjectSettings() { if (!project.value) return; const id = project.value.id, actor = user.value?.id + ':' + user.value?.role; showInspector(); panel.value = 'settings'; await run(async () => { const [, jobs] = await Promise.all([settingsHistoryPages.first(), projectOwner.value ? api(`/projects/${id}/sync`) : Promise.resolve([])]); if (project.value?.id === id && actor === user.value?.id + ':' + user.value?.role) projectSyncJobs.value = jobs }); if (window.innerWidth < 1200) { await nextTick(); document.querySelector('.inspector')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) } }
async function moreSettingsHistory() {
  if (!project.value || busy.value || settingsHistoryLoading.value) return
  errorMessage.value = ''
  try { await settingsHistoryPages.more() } catch (e) { if (page.value === 'editor' && panel.value === 'settings') errorMessage.value = errorText(e) }
}
// Settings responses carry the latest document, which may be newer than the board. Adopting its revision
// would hide that save and let the next one overwrite it (#99).
function adoptSettings(next: ProjectItem) {
  const current = project.value
  project.value = current?.id === next.id ? { ...next, revision: current.revision, yaml: current.yaml, name: current.name } : next
}
async function saveProjectSettings() { if (!project.value || !projectOwner.value) return; await run(async () => {
  adoptSettings(await api(`/projects/${project.value!.id}/settings`, 'PATCH', { ...projectSettings.value, expectedSettingsVersion: project.value!.settings_version }))
  projectSettings.value = { visibility: project.value!.visibility, sync_repository: project.value!.sync_repository || '', sync_branch: project.value!.sync_branch || 'main' }
  shareUrl.value = ''; embedCode.value = ''; await loadBasics(); await settingsHistoryPages.first(); projectSyncJobs.value = await api(`/projects/${project.value!.id}/sync`); notice.value = t('saved')
}) }
const shareReady = ref(false), shareLimited = ref(false), shareDate = ref('')
let originalExpiry: string | null = null, originalLocalDate = ''
const shareZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const shareContext = computed(() => panel.value === 'settings' && projectOwner.value && project.value?.visibility === 'private' ? project.value.id : '')
function applyExpiry(iso: string | null) {
  shareLimited.value = !!iso
  const date = iso ? new Date(iso) : null
  shareDate.value = date ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''
  originalExpiry = iso
  originalLocalDate = shareDate.value
  shareReady.value = true
}
watch(shareContext, async (id, _, onCleanup) => {
  shareReady.value = false
  shareUrl.value = embedCode.value = ''
  if (!id) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const status = await api(`/projects/${id}/share`, 'GET', undefined, false, controller.signal)
    if (!controller.signal.aborted) applyExpiry(status.expiresAt)
  } catch (e) { if (!controller.signal.aborted) errorMessage.value = errorText(e) }
})
watch([shareLimited, shareDate], () => { shareUrl.value = embedCode.value = '' }, { flush: 'sync' })
const shareBlocked = computed(() => busy.value || projectSettingsDirty.value || (!!shareContext.value && !shareReady.value))
async function shareProject(embed = false) {
  if (!project.value || shareBlocked.value) return
  const current = project.value, actor = user.value
  await run(async () => {
    let path = `/?public=${current.id}`
    if (current.visibility === 'private') {
      // Recopying must not round an existing deadline or overwrite another owner's edit.
      const unchanged = shareLimited.value === !!originalExpiry && (!shareLimited.value || shareDate.value === originalLocalDate)
      const date = shareLimited.value ? new Date(unchanged && originalExpiry ? originalExpiry : shareDate.value) : null
      if (date && !(date.getTime() > Date.now())) throw Error(t('shareFuture'))
      const body = unchanged ? undefined : { expiresAt: date?.toISOString() ?? null }
      const link = await api(`/projects/${current.id}/share`, 'POST', body)
      if (shareContext.value !== current.id || user.value !== actor) return
      path = link.path
      applyExpiry(link.expiresAt)
    }
    if (project.value?.id !== current.id || user.value !== actor) return
    shareUrl.value = new URL(path, window.location.origin).href
    const value = embed ? embedMarkup(window.location.origin, path, current.name, lang.value, user.value?.theme || 'light') : shareUrl.value
    if (embed) embedCode.value = value
    try { await navigator.clipboard.writeText(value); notice.value = t(embed ? 'embedCopied' : 'linkCopied') }
    catch { notice.value = t(embed ? 'embedCopyHint' : 'copyLink') }
  })
}
async function revokeShare() { if (!project.value || !projectOwner.value) return; await run(async () => { const id = project.value!.id; await api(`/projects/${id}/share`, 'DELETE'); if (shareContext.value !== id) return; applyExpiry(null); shareUrl.value = ''; embedCode.value = ''; notice.value = t('linkRevoked') }) }
async function refreshProjectSync() { if (!project.value || !projectOwner.value) return; projectSyncJobs.value = await api(`/projects/${project.value.id}/sync`) }
async function githubTargetUpdated(value: ProjectItem) {
  if (project.value?.id !== value.id) return
  adoptSettings(value)
  projectSettings.value.sync_repository = value.sync_repository || ''; projectSettings.value.sync_branch = value.sync_branch || 'main'
  await run(async () => { await settingsHistoryPages.first(); await refreshProjectSync(); await loadBasics() })
}
async function loadSharedProject() {
  const params = new URLSearchParams(window.location.search)
  const path = params.get('share') ? `/shared/${encodeURIComponent(params.get('share')!)}` : params.get('public') ? `/public/projects/${encodeURIComponent(params.get('public')!)}` : ''
  if (!path) return false
  try {
    sharedProject.value = await api(path)
    const doc = parseHardwareYaml(sharedProject.value!.yaml || '') as Diagram
    sharedVoltages.value = resolveVoltages(doc)
    sharedNodes.value = doc.nodes.map(n => ({ id: n.id, type: n.annotation ? 'annotation' : 'hardware', position: n.position, data: { annotation: n.annotation, block: n.block, visibleProperties: n.visibleProperties } }))
    sharedEdges.value = doc.edges.map(e => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourcePort, targetHandle: e.targetPort, type: 'routed', label: doc.nodes.find(n => n.id === e.source)?.block.ports.find(p => p.id === e.sourcePort)?.protocol || '', data: { route: e.route, editable: false, labelColor: edgeLabelColor(), color: findEdgeColor(e, doc), bidirectional: isBidirectionalEdge(e, doc) } }))
  } catch (e) { shareError.value = errorText(e) }
  return true
}
const projectNameInput = ref<{ focus: () => void }>()
watch(showNewProject, async visible => {
  if (visible) { await nextTick(); projectNameInput.value?.focus() }
})
const newProjectTemplate = ref<TemplateId>('empty'), showGuide = ref(false)
async function createFromTemplate(id: TemplateId) { newProjectTemplate.value = id; newProjectName.value = ''; await createProject() }
// Templates are self-contained snapshots (#26): creating one never reads the library or other projects.
async function createProject() { await run(async () => { const yaml = YAML.stringify(templateDiagram(newProjectTemplate.value, lang.value, newProjectName.value.trim() || (newProjectTemplate.value === 'empty' ? t('newProject') : ''))); newProjectTemplate.value = 'empty'; const made = await api('/projects', 'POST', { yaml }); showNewProject.value = false; newProjectName.value = ''; await loadBasics(); await openProject(made.id) }) }
async function importProject(file?: File) { if (!file) return; await run(async () => { const yaml = await file.text(); await api('/validate', 'POST', { kind: 'project', yaml }); const made = await api('/projects', 'POST', { yaml, summary: 'Imported YAML' }); await loadBasics(); await openProject(made.id) }) }
async function saveProject() { await submitRevision() }
// `replaced` is the revision the person decided to replace. Otherwise newer revisions are combined.
async function submitRevision(replaced?: number) {
  const current = project.value, context = editorContext
  if (!current || !editable.value || savingProject.value || pendingDraft.value || saveConflict.value) return
  await run(async () => {
    if (yamlDirty.value) throw new Error(t('unappliedYaml'))
    syncFromGraph()
    const yaml = yamlDraft.value, summary = changeSummary.value
    savingProject.value = true
    saveFailed.value = false
    try {
      const result = await saveRevision<ProjectItem, any>({
        yaml, baseRevision: replaced ?? baseRevision(), combine: replaced === undefined, ...mergeSources(current.id, context),
        save: (content, expectedRevision) => api('/projects/' + current.id, 'PUT', { yaml: content, expectedRevision, summary: summary.trim() || undefined }),
      })
      if (!result) return
      if (result.status === 'conflict') {
        saveFailed.value = true
        showConflict(result)
        return
      }
      if (result.status === 'same') {
        // The server already has this work, for example when the answer to a previous save was lost.
        const { remote } = result
        const shown = adoptSaved(remote, yaml)
        notice.value = mergeText(shown ? 'same' : 'later', lang.value, { remote: remote.revision, revision: remote.revision })
        if (!shown) remoteRevision.value = { revision: remote.revision, author: null }
      } else {
        const { saved, remote } = result
        const stored = parseHardwareYaml(result.yaml) as Diagram
        const acknowledged = applyTextAuthors(stored.nodes, saved.annotation_authors) ? YAML.stringify(stored, { lineWidth: 0 }) : result.yaml
        if (changeSummary.value === summary) changeSummary.value = ''
        if (remote) {
          const detail = { ...remote, name: stored.name, revision: saved.revision, yaml: acknowledged, text_authors: { ...remote.text_authors, ...saved.text_authors } }
          const shown = adoptSaved(detail, yaml)
          notice.value = mergeText(shown ? 'saved' : 'later', lang.value, { remote: remote.revision, revision: saved.revision })
          if (!shown) remoteRevision.value = { revision: saved.revision, author: null }
        } else {
          current.revision = saved.revision
          textPeople.value = { ...textPeople.value, ...saved.text_authors }
          current.yaml = acknowledged
          expectedRevisionOverride.value = null
          // Edits made during the request still need saving. Only acknowledge the submitted snapshot.
          draftBaseline.value = acknowledged
          if (applyTextAuthors(diagram.value.nodes, saved.annotation_authors)) syncFromGraph()
        }
      }
      stopDraftTimer()
      recordDraft()
    } catch (error) {
      if (context !== editorContext) return
      saveFailed.value = true
      throw error
    } finally {
      if (context === editorContext) savingProject.value = false
    }
    await loadRevisions()
    await loadBasics()
  })
  if (context === editorContext) await resolveConflict()
}
async function applyYaml() { await run(async () => {
  await api('/validate', 'POST', { kind: 'project', projectId: project.value?.id, yaml: yamlDraft.value })
  const next = parseHardwareYaml(yamlDraft.value) as Diagram
  await categoryContext.ensure(next.nodes.flatMap(node => [node.block.category, node.block.subcategory].filter((slug): slug is string => !!slug)))
  clearSelection()
  diagram.value = next
  yamlDirty.value = false; yamlError.value = ''; graphFromDiagram()
}) }
function onYamlInput() {
  yamlDirty.value = yamlDraft.value !== draftBaseline.value || yamlDraft.value !== graphSnapshot()
  yamlError.value = ''
}
function makeNode(item: LibraryItem, position?: { x: number; y: number }) {
  if (!editable.value) return
  const block = parseHardwareYaml(item.yaml) as Block
  const node: DiagramNode = { id: crypto.randomUUID(), position: position || { x: 60 + (diagram.value.nodes.length % 3) * 250, y: 80 + Math.floor(diagram.value.nodes.length / 3) * 220 }, block, libraryId: item.id, libraryVersion: item.latest_version }
  latestVersions.value = { ...latestVersions.value, [item.id]: item.latest_version }
  insertNode(node)
}
function updateAnnotation(id: string, patch: Partial<Annotation>) {
  const node = diagram.value.nodes.find(n => n.id === id)
  if (!canChangeVisibility.value || !node?.annotation) return
  Object.assign(node.annotation, patch)
  const flow = flowNodes.value.find(n => n.id === id)
  if (flow) flow.data.annotation = node.annotation
  syncFromGraph()
}
function addAnnotation(annotation: Annotation, name: string, image?: string) {
  if (!board.value || !canChangeVisibility.value) return
  const rect = board.value.getBoundingClientRect()
  const center = screenToFlowCoordinate({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
  const position = { x: Math.round(center.x - annotation.width / 2), y: Math.round(center.y - annotation.height / 2) }
  while (diagram.value.nodes.some(n => n.position.x === position.x && n.position.y === position.y)) {
    position.x += 32
    position.y += 32
  }
  insertNode({ id: crypto.randomUUID(), position, annotation, block: { name, function: 'annotation', ports: [], ...(image ? { image } : {}) } })
  pendingNodeFocus = null
  if (annotation.kind === 'text') {
    showInspector()
    nextTick(() => document.querySelector<HTMLTextAreaElement>('#annotation-content')?.select())
  }
}
function addText() {
  addAnnotation({ kind: 'text', width: 240, height: 88, text: t('initialText'), fontSize: 22, fontWeight: 500,
    align: 'left', italic: false, color: '', author: user.value?.id }, t('boardText'))
}
function addImage(item: GalleryImage, width: number, height: number) {
  const scale = Math.min(1, 280 / width, 220 / height)
  addAnnotation({ kind: 'image', width: Math.max(32, Math.round(width * scale)), height: Math.max(32, Math.round(height * scale)) }, item.name, item.url)
}
let pendingNodeFocus: string | null = null
async function focusInsertedNode() {
  const id = pendingNodeFocus
  if (!id) return
  pendingNodeFocus = null
  await nextTick()
  if (selectedNode.value === id) board.value?.querySelector<HTMLElement>(`.vue-flow__node[data-id="${id}"]`)?.focus({ preventScroll: true })
}
function insertNode(node: DiagramNode) {
  removeSelectedElements()
  diagram.value.nodes.push(node)
  flowNodes.value = [...flowNodes.value, {
    id: node.id, type: node.annotation ? 'annotation' : 'hardware', position: node.position, selected: true,
    draggable: node.positionLocked ? false : undefined,
    data: { annotation: node.annotation, locked: node.positionLocked, block: node.block, visibleProperties: node.visibleProperties, libraryId: node.libraryId, libraryVersion: node.libraryVersion },
  }]
  selectedNode.value = node.id
  selectedEdge.value = null
  panel.value = 'properties'
  syncFromGraph()
  pendingNodeFocus = node.id
  if (smallScreen.value) paletteCollapsed.value = true
  if (node.annotation && diagram.value.nodes.length > 1) return
  setTimeout(() => fitView({ padding: 0.1, maxZoom: 1 }), 50)
}
async function addCatalogBlock(item: CatalogBlockItem, position?: { x: number; y: number }) {
  if (page.value !== 'editor' || !project.value || !editable.value || busy.value || addingBlocks.has(item.id)) return
  const context = editorContext
  addingBlocks.set(item.id, context)
  errorMessage.value = ''
  try {
    const detail: LibraryItem = await api(`/blocks/${item.id}`)
    if (context !== editorContext || !editable.value) return
    await categoryContext.ensure(blockCategorySlugs(detail.yaml))
    if (context === editorContext && editable.value) makeNode(detail, position)
  } catch (error) {
    if (context === editorContext) errorMessage.value = errorText(error)
  } finally {
    if (addingBlocks.get(item.id) === context) addingBlocks.delete(item.id)
  }
}
function dragStart(event: DragEvent, item: CatalogBlockItem) {
  if (editable.value) event.dataTransfer?.setData('application/hardware-block', item.id)
}
function dropBlock(event: DragEvent) {
  event.preventDefault()
  const id = event.dataTransfer?.getData('application/hardware-block')
  const item = blocks.value.find(block => block.id === id)
  if (item) void addCatalogBlock(item, screenToFlowCoordinate({ x: event.clientX, y: event.clientY }))
}
function powerError(issue: NonNullable<ReturnType<typeof powerConflict>>) {
  return t('powerMismatch').replace('{v}', String(issue.voltage)).replace('{range}', `${issue.min}–${issue.max}`).replace('{port}', () => issue.label)
}
function voltageError(a: Port, b: Port) {
  const conflict = powerConflict(a, b)
  if (conflict) return powerError(conflict)
  const issue = voltageIssue(a, b)
  return issue === 'voltageMismatch' ? t(issue).replace('{a}', String(a.logicVoltage)).replace('{b}', String(b.logicVoltage)) : ''
}
async function connect(edge: Connection) {
  if (!editable.value || !edge.source || !edge.target || !edge.sourceHandle || !edge.targetHandle) return
  const source = diagram.value.nodes.find(n => n.id === edge.source)?.block.ports.find(p => p.id === edge.sourceHandle)
  const target = diagram.value.nodes.find(n => n.id === edge.target)?.block.ports.find(p => p.id === edge.targetHandle)
  const candidate = { id: crypto.randomUUID(), source: edge.source, target: edge.target, sourcePort: edge.sourceHandle, targetPort: edge.targetHandle }
  const next = { ...diagram.value, edges: [...diagram.value.edges, candidate] }
  const check = resolveVoltages(next).edges.get(candidate.id)
  if (check?.electrical?.fault || check?.status === 'unverified' && check.nominal === 'mismatch') {
    const result = check.electrical
    const cause = result?.fault ?? result?.checks.find(c => c.margin === undefined)
    errorMessage.value = [voltageText[lang.value][check.status], cause && checkLabel(cause, lang.value, result?.pull)].filter(Boolean).join(' · ')
    return
  }
  if ((!check?.electrical || check.status === 'incomplete') && source && target && (source.protocol.trim() === target.protocol.trim() ||
    source.compatibleWith?.some(p => p.trim() === target.protocol.trim()) ||
    target.compatibleWith?.some(p => p.trim() === source.protocol.trim()))) {
    const a = voltages.value.port(edge.source, source.id)
    const b = voltages.value.port(edge.target, target.id)
    const from = { ...source, voltage: a?.power.value, logicVoltage: a?.logic.value }
    const to = { ...target, logicVoltage: b?.logic.value }
    if (check?.status === 'incomplete' || voltageIssue(from, to) === 'missingVoltage') {
      const missing = a?.logic.value === undefined ? source : target
      const node = diagram.value.nodes.find(n => n.id === (missing === source ? edge.source : edge.target))
      const ref = usesOutputRail(missing)
        ? node?.block.ports.find(p => p.id === missing.voltageFrom) || missing
        : node?.block.ports.find(p => p.id === missing.logicVoltageFrom)
      errorMessage.value = t(ref ? 'missingSupply' : 'missingSignal')
        .replace('{port}', () => missing.label).replace('{block}', () => node?.block.name || '')
        .replace('{ref}', () => ref?.label || '')
      return
    }
    const message = voltageError(from, to)
    if (message) { errorMessage.value = message; return }
  }
  await run(async () => { await api('/validate', 'POST', { kind: 'project', projectId: project.value?.id, yaml: YAML.stringify(next), connecting: candidate.id }); diagram.value.edges.push(candidate); flowEdges.value.push({ id: candidate.id, source: candidate.source, target: candidate.target, sourceHandle: candidate.sourcePort, targetHandle: candidate.targetPort, type: 'routed', domAttributes: { tabindex: 0 }, label: findProtocol(candidate), data: { editable: editable.value, labelColor: edgeLabelColor(), color: findEdgeColor(candidate), bidirectional: isBidirectionalEdge(candidate) } }); selectedEdge.value = candidate.id; selectedNode.value = null })
}
const board = ref<HTMLElement>()
function duplicateNode() {
  if (!editable.value || busy.value || yamlDirty.value || !selected.value || !user.value) return
  insertNode(claimTexts([copyDiagramNode(selected.value, diagram.value.nodes)], user.value.id)[0])
  if (smallScreen.value) closePanels()
}
function focusBoardSelection(event: MouseEvent) {
  if (!(event.target instanceof Element) || event.target.closest('a,button,input,textarea,select,[contenteditable]')) return
  event.target.closest<HTMLElement | SVGElement>('.vue-flow__node,.vue-flow__edge')?.focus({ preventScroll: true })
}
function onBoardKey(event: KeyboardEvent) {
  if (!editable.value || busy.value || yamlDirty.value || saveConflict.value || pendingDraft.value || !(event.target instanceof Element)) return
  if (event.target.closest('a,button,input,textarea,select,[contenteditable],[role="textbox"]')) return
  const target = event.target.closest('.vue-flow__node,.vue-flow__edge')
  if (!target) return
  const id = target.getAttribute('data-id')
  // SVG edge wrappers need explicit keyboard activation in addition to a lowercase tabindex.
  if (id && target.classList.contains('vue-flow__edge') && (event.key === 'Enter' || event.key === ' ') &&
      !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !event.isComposing) {
    const edge = findEdge(id)
    if (edge) {
      event.preventDefault()
      event.stopPropagation()
      addSelectedEdges([edge])
    }
    return
  }
  if (event.defaultPrevented || !target.classList.contains('selected') || getSelectedNodes.value.length + getSelectedEdges.value.length > 1) return
  const kind = target.classList.contains('vue-flow__node') ? 'node' : 'edge'
  if (!id || id !== (kind === 'node' ? selectedNode.value : selectedEdge.value)) return
  const action = canvasShortcut(event, kind)
  if (!action) return
  event.preventDefault()
  if (event.repeat) return
  if (action === 'duplicate') duplicateNode()
  else if (kind === 'node') removeNode()
  else removeEdge()
}
const shortcuts = ref<InstanceType<typeof ShortcutDialog>>()
const editHistory = createDiagramHistory()
let clipboard: DiagramFragment | null = null
let gesture: object = {}
function startGesture() { gesture = {} }
function resetEditing() {
  savingProject.value = saveFailed.value = false
  panning.value = false
  editHistory.reset()
  clipboard = null
  pendingNodeFocus = null
  startGesture()
}
watch(diagram, () => {
  if (page.value === 'editor' && editable.value) editHistory.record(diagram.value, gesture)
}, { deep: true, flush: 'post' })

function clearSelection() {
  nodesSelectionActive.value = false
  removeSelectedElements()
  selectedNode.value = selectedEdge.value = null
}
function replaceBoard(doc: Diagram, pasted: DiagramNode[] = []) {
  nodesSelectionActive.value = false
  selectedNode.value = pasted.length === 1 ? pasted[0].id : null
  selectedEdge.value = null
  pendingNodeFocus = selectedNode.value
  diagram.value = doc
  graphFromDiagram(false, new Set(pasted.map(n => n.id)))
  syncFromGraph()
  board.value?.focus({ preventScroll: true })
}
function removeSelection(ids: Set<string>) {
  const edges = new Set(getSelectedEdges.value.map(edge => edge.id))
  const doc = diagram.value
  replaceBoard({
    ...doc,
    nodes: doc.nodes.filter(n => !ids.has(n.id)),
    edges: doc.edges.filter(e => !ids.has(e.source) && !ids.has(e.target) && !edges.has(e.id)),
  })
}
function pasteBlocks(fragment: DiagramFragment) {
  const doc = diagram.value
  if (doc.nodes.length + fragment.nodes.length > 500 || doc.edges.length + fragment.edges.length > 2000) {
    errorMessage.value = t('pasteLimit')
    return
  }
  const part = pasteFragment(doc, fragment)
  if (user.value) claimTexts(part.nodes, user.value.id)
  replaceBoard({ ...doc, nodes: [...doc.nodes, ...part.nodes], edges: [...doc.edges, ...part.edges] }, part.nodes)
  if (smallScreen.value) closePanels()
  nextTick(() => fitView({ padding: 0.1, maxZoom: 1 }))
}
function showShortcuts() {
  closeMenus()
  shortcuts.value?.open()
}
function stopPan(event?: Event) {
  if (!(event instanceof KeyboardEvent) || event.key === ' ') panning.value = false
}
function fitBoard(selection: boolean) {
  const ids = new Set(getSelectedNodes.value.map(node => node.id))
  if (selection && !ids.size) {
    for (const edge of getSelectedEdges.value) {
      ids.add(edge.source)
      ids.add(edge.target)
    }
    if (!ids.size) return
  }
  if (smallScreen.value) closePanels()
  void fitView({ nodes: selection ? [...ids] : undefined, padding: 0.12, maxZoom: selection ? 1.5 : 1 })
}
function navigateEditor(command: ReturnType<typeof editorCommand>, event: KeyboardEvent) {
  if (!command) return false
  switch (command) {
    case 'zoomIn': void zoomIn(); break
    case 'zoomOut': void zoomOut(); break
    case 'actualSize': void zoomTo(1); break
    case 'fit':
    case 'fitSelection': fitBoard(command === 'fitSelection'); break
    case 'pan':
      if (event.target instanceof Element && event.target.closest('button,a,summary')) return false
      panning.value = true
      event.stopPropagation()
      break
    case 'blocks':
      if (!event.repeat) togglePalette()
      break
    case 'search':
      if (smallScreen.value) inspectorCollapsed.value = true
      paletteCollapsed.value = false
      nextTick(() => {
        const input = document.querySelector<HTMLInputElement>('#block-palette input[type="search"]')
        input?.focus()
        input?.select()
      })
      break
    case 'properties':
    case 'yaml':
    case 'ai':
    case 'history':
    case 'settings':
      if (event.repeat || busy.value) break
      if (command === 'properties' && !inspectorCollapsed.value && panel.value === command) {
        inspectorCollapsed.value = true
      } else if (command === 'settings') void openProjectSettings()
      else if (command === 'ai') openAi()
      else {
        showInspector()
        panel.value = command
        if (command === 'history') void loadRevisions()
      }
      break
    default: return false
  }
  event.preventDefault()
  closeMenus()
  return true
}
const groupedSelection = computed(() => getSelectedNodes.value.some(n => n.data.groupId))
const lockedSelection = computed(() => getSelectedNodes.value.some(n => n.data.locked))
function organizeSelection(action: 'group' | 'ungroup' | 'lock' | 'unlock') {
  if (!editable.value || busy.value || yamlDirty.value || saveConflict.value || pendingDraft.value) return
  const ids = new Set(getSelectedNodes.value.map(n => n.id))
  const nodes = organizeBlocks(diagram.value.nodes, ids, action)
  if (nodes !== diagram.value.nodes) replaceBoard({ ...diagram.value, nodes }, nodes.filter(n => ids.has(n.id)))
}
function onEditorKey(event: KeyboardEvent) {
  if (!board.value || page.value !== 'editor' || !project.value || document.querySelector('dialog[open]') ||
      event.defaultPrevented || event.isComposing || !(event.target instanceof Element)) return
  const command = editorCommand(event)
  const field = event.target.closest('input,textarea,select,[contenteditable],[role="textbox"],[role="combobox"]')
  if (field && command !== 'save') {
    if (event.key === 'Escape' && field.closest('#block-palette')) {
      event.preventDefault()
      paletteCollapsed.value = true
      board.value.focus({ preventScroll: true })
    }
    return
  }
  if (!event.repeat) startGesture()
  if (navigateEditor(command, event)) return
  if (command === 'help') {
    event.preventDefault()
    if (!event.repeat) showShortcuts()
    return
  }
  if (event.key === 'Escape') {
    stopPan()
    closeMenus()
    clearSelection()
    return
  }
  if (!editable.value) return
  if (command === 'save') {
    event.preventDefault()
    if (event.repeat || busy.value || pendingDraft.value || saveConflict.value) return
    closeMenus()
    void saveProject()
    return
  }
  if (busy.value || yamlDirty.value || saveConflict.value || pendingDraft.value) return
  if (event.target.closest('a,button,summary') && !['undo', 'redo'].includes(command || '')) return
  if (window.getSelection()?.toString() && ['copy', 'cut', 'all'].includes(command || '')) return
  const ids = new Set(getSelectedNodes.value.map(node => node.id))
  if (ids.size && (event.target === board.value || event.target.closest('.vue-flow__node.selected')) && !event.altKey && !event.ctrlKey && !event.metaKey &&
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
    // Handle arrows before Vue Flow so focused nodes respect position locks.
    event.stopPropagation()
    event.preventDefault()
    const step = event.shiftKey ? 20 : 5
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
    for (const { id, position, data } of getSelectedNodes.value) {
      if (data.locked) continue
      updateNode(id, { position: { x: position.x + dx, y: position.y + dy } })
    }
    return
  }
  const count = ids.size + getSelectedEdges.value.length
  const groupFocused = count && (event.target === board.value || (count > 1 && board.value.contains(event.target)))
  const action = command ?? (groupFocused ? canvasShortcut(event, ids.size ? 'node' : 'edge') : null)
  if (command && !ids.size && (event.altKey || ['group', 'ungroup', 'lock', 'spaceX', 'spaceY'].includes(command))) return
  if (!action || ((action === 'copy' || action === 'cut') && !ids.size)) return
  event.preventDefault()
  if (event.repeat && action !== 'undo' && action !== 'redo') return
  switch (action) {
    case 'group':
    case 'ungroup':
    case 'lock':
      organizeSelection(action)
      break
    case 'left': case 'right': case 'top': case 'bottom':
    case 'centerX': case 'centerY': case 'spaceX': case 'spaceY': {
      event.stopPropagation()
      const sizes = new Map(getSelectedNodes.value.map(n => [n.id, n.dimensions]))
      for (const [id, position] of layoutBlocks(diagram.value.nodes, sizes, action)) updateNode(id, { position })
      break
    }
    case 'undo':
    case 'redo': {
      const doc = editHistory.step(action === 'undo' ? -1 : 1)
      if (doc) replaceBoard(doc)
      break
    }
    case 'all':
      addSelectedElements([...getNodes.value, ...getEdges.value])
      selectedEdge.value = null
      selectedNode.value = getNodes.value.length === 1 ? getNodes.value[0].id : null
      board.value.focus({ preventScroll: true })
      break
    case 'copy':
    case 'cut':
      clipboard = copyFragment(diagram.value, ids)
      if (action === 'cut') removeSelection(ids)
      break
    case 'paste':
      if (clipboard) pasteBlocks(clipboard)
      break
    case 'duplicate':
      pasteBlocks(copyFragment(diagram.value, ids))
      break
    case 'remove':
      removeSelection(ids)
      break
  }
}
onMounted(() => {
  window.addEventListener('keydown', onEditorKey, true)
  window.addEventListener('keyup', stopPan, true)
  window.addEventListener('blur', stopPan)
  window.addEventListener('pointerdown', startGesture, true)
  window.addEventListener('focusin', startGesture, true)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onEditorKey, true)
  window.removeEventListener('keyup', stopPan, true)
  window.removeEventListener('blur', stopPan)
  window.removeEventListener('pointerdown', startGesture, true)
  window.removeEventListener('focusin', startGesture, true)
})
function removeNode() { if (!editable.value || !selectedNode.value) return; const id = selectedNode.value; diagram.value.nodes = diagram.value.nodes.filter(n => n.id !== id); flowNodes.value = flowNodes.value.filter(n => n.id !== id); flowEdges.value = flowEdges.value.filter(e => e.source !== id && e.target !== id); selectedNode.value = null; syncFromGraph() }
function resetEdgeRoute() { if (!editable.value || !selectedEdge.value) return; const edge = flowEdges.value.find(e => e.id === selectedEdge.value); if (edge?.data) { edge.data.route = undefined; syncFromGraph() } }
function removeEdge() { if (!editable.value || !selectedEdge.value) return; flowEdges.value = flowEdges.value.filter(e => e.id !== selectedEdge.value); selectedEdge.value = null; syncFromGraph() }
function updateNodeLink(index: number, label: string, url: string, remove = false) {
  if (!selected.value || !editable.value) return
  selected.value.block.properties = editPropertiesLink(selected.value.block.properties, index, label, url, remove)
  const node = flowNodes.value.find(n => n.id === selectedNode.value)
  if (node) node.data.block = { ...selected.value.block }
  syncFromGraph()
}
async function applyNodeLink(index: number, label: string, url: string, remove = false) { await run(async () => { updateNodeLink(index, label, url, remove); if (index >= propertyLinks(selected.value?.block.properties).length && !remove) { nodeLinkLabel.value = ''; nodeLinkUrl.value = '' } }) }
function setBlockLink(index: number, label: string, url: string, remove = false) {
  const block = parseHardwareYaml(blockDraft.value) as Block
  if (!block || typeof block !== 'object') throw new Error(t('invalid'))
  block.properties = editPropertiesLink(block.properties, index, label, url, remove)
  blockDraft.value = YAML.stringify(block, { lineWidth: 0 })
}
async function applyBlockLink(index: number, label: string, url: string, remove = false) { await run(async () => { setBlockLink(index, label, url, remove); if (index >= propertyLinks(libraryProperties(blockDraft.value)).length && !remove) { libraryLinkLabel.value = ''; libraryLinkUrl.value = '' } }) }
function updateNodeField(field: 'name' | 'function' | 'model' | 'image', value: string) { if (!selected.value || !editable.value) return; selected.value.block[field] = value; const n = flowNodes.value.find(x => x.id === selectedNode.value); if (n) n.data.block = { ...selected.value.block }; syncFromGraph() }
async function setNodeColor(value: string) { await run(async () => { if (!editable.value || !selected.value) return; if (value && !safeHexColor(value)) throw new Error(t('invalidBlockColor')); if (value) selected.value.block.color = value; else delete selected.value.block.color; const node = flowNodes.value.find(n => n.id === selectedNode.value); if (node) node.data.block = { ...selected.value.block }; syncFromGraph() }) }
const draftPorts = computed(() => {
  try {
    const ports = (parseHardwareYaml(blockDraft.value) as Block)?.ports
    if (Array.isArray(ports) && ports.every(p => typeof p?.protocol === 'string' &&
      (p.compatibleWith === undefined || (Array.isArray(p.compatibleWith) && p.compatibleWith.every(v => typeof v === 'string'))))) return ports
  } catch { /* Keep the YAML editor usable while the draft is incomplete. */ }
  return []
})
const libraryProtocols = computed(() => draftPorts.value.map(p => p.protocol.trim()))
const projectProtocols = computed(() => [...new Set(diagram.value.nodes.flatMap(n => n.block.ports.map(p => p.protocol.trim())))].slice(0, 12))
function setLibraryPort(index: number, port: Port) {
  if (!libraryEditable.value || busy.value) return
  const block = parseHardwareYaml(blockDraft.value) as Block
  block.ports[index] = port
  blockDraft.value = YAML.stringify(block, { lineWidth: 0 })
}
function setProjectPort(index: number, port: Port) {
  const node = selected.value
  if (!node || !editable.value || busy.value || yamlDirty.value || pendingDraft.value || saveConflict.value) return
  if (!supportsConnections(diagram.value, node.id, port)) {
    errorMessage.value = t('protocolInUse')
    return
  }
  const conflict = powerEditConflict(diagram.value, node.id, port)
  if (conflict) {
    errorMessage.value = powerError(conflict)
    return
  }
  const peers = connectedPorts(diagram.value, node.id, port)
  const incompatible = peers.find(other => !port.electrical && !other.electrical && !usesOutputRail(port) && !usesOutputRail(other) && voltageIssue(port, other) === 'voltageMismatch')
  if (incompatible) {
    errorMessage.value = voltageError(port, incompatible)
    return
  }
  errorMessage.value = ''
  notice.value = ''
  node.block.ports[index] = port
  const flow = flowNodes.value.find(n => n.id === node.id)
  if (flow) flow.data.block = { ...node.block }
  syncFromGraph()
}
function setNodeNotes(value: string) { if (!editable.value || !selected.value) return; selected.value.block.properties = { ...(selected.value.block.properties || {}), notes: value }; const node = flowNodes.value.find(n => n.id === selectedNode.value); if (node) node.data.block = { ...selected.value.block }; syncFromGraph() }
async function updateNodeToLatest() {
  const node = selected.value, owner = project.value?.id
  if (!node?.libraryId || !canChangeVisibility.value) return
  const libraryId = node.libraryId
  await run(async () => {
    const item = await api(`/blocks/${libraryId}`)
    if (project.value?.id !== owner || selected.value !== node || !editable.value) return
    const block = parseHardwareYaml(item.yaml) as Block
    const next = { ...diagram.value, nodes: diagram.value.nodes.map(n => n.id === node.id ? { ...n, block } : n) }
    await api('/validate', 'POST', { kind: 'project', projectId: owner, yaml: YAML.stringify(next) })
    if (project.value?.id !== owner || selected.value !== node || !editable.value) return
    node.block = block
    node.libraryVersion = item.latest_version
    latestVersions.value = { ...latestVersions.value, [libraryId]: item.latest_version }
    graphFromDiagram()
  })
}

async function loadRevisions() {
  if (!project.value) return
  diffText.value = ''; compareFrom.value = null; compareTo.value = null
  try { await revisionPages.first() } catch (e) { if (page.value === 'editor') errorMessage.value = errorText(e) }
}
async function moreRevisions() {
  if (!project.value || busy.value || revisionsLoading.value) return
  errorMessage.value = ''
  try { await revisionPages.more() } catch (e) { if (page.value === 'editor') errorMessage.value = errorText(e) }
}
async function compareRevisions() { if (!project.value || compareFrom.value == null || compareTo.value == null) return; await run(async () => { diffText.value = await api(`/projects/${project.value!.id}/diff?from=${compareFrom.value}&to=${compareTo.value}`, 'GET', undefined, true) }) }
async function restoreRevision(revision: number) { if (!project.value || !editable.value) return; await run(async () => { await api(`/projects/${project.value!.id}/restore`, 'POST', { revision, expectedRevision: project.value!.revision }); await openProject(project.value!.id) }) }
async function deleteProject(id: string) { if (!accountEditable.value || !confirm(t('moveToTrashConfirm'))) return; await run(async () => { await api(`/projects/${id}`, 'DELETE'); if (project.value?.id === id) { project.value = null; page.value = 'projects' }; await loadBasics() }) }
function download(name: string, data: string, mime: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: mime })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }
function exportYaml() { if (project.value) download(`${project.value.name}.yaml`, YAML.stringify(withoutTextAuthors(diagram.value), { lineWidth: 0 }), 'text/yaml') }
async function exportImage(format: 'svg' | 'png') {
  const element = document.querySelector('.canvas .vue-flow') as HTMLElement
  if (!element || !project.value) return
  await run(async () => {
    const backgroundColor = getComputedStyle(element.closest('.canvas')!).getPropertyValue('--bg').trim()
    const frame = createExportFrame(element)
    try {
      // Reset logical insets too: computed inset-inline can retain the offscreen offset.
      const options = { backgroundColor, style: { position: 'relative', inset: 'auto', insetInline: 'auto', insetBlock: 'auto', left: '0', top: '0' } }
      const data = format === 'svg' ? await toSvg(frame, options) : await toPng(frame, { ...options, pixelRatio: 2 })
      const a = document.createElement('a')
      a.href = data
      a.download = `${project.value!.name}.${format}`
      a.hidden = true
      document.body.append(a)
      try { a.click() } finally { setTimeout(() => a.remove(), 1000) }
    } finally { frame.remove() }
  })
}

async function openLibrary() { await run(async () => { await loadBasics(); page.value = 'library'; if (blockSelection.value) await selectBlock(blockSelection.value.id) }) }
async function loadBlockVersions() {
  if (!blockSelection.value) return
  blockDiffText.value = ''; blockCompareFrom.value = null; blockCompareTo.value = null
  try { await blockVersionPages.first() } catch (e) { if (page.value === 'library') errorMessage.value = errorText(e) }
}
async function moreBlockVersions() {
  if (!blockSelection.value || busy.value || blockVersionsLoading.value) return
  errorMessage.value = ''
  try { await blockVersionPages.more() } catch (e) { if (page.value === 'library') errorMessage.value = errorText(e) }
}
async function selectBlock(id: string) {
  const generation = ++blockSelectionGeneration
  blockSummary.value = ''
  pendingSchematic.value = undefined
  showNewBlock.value = false; pendingBlockRestore.value = null; blockSelection.value = null; blockDraft.value = ''; errorMessage.value = ''
  try {
    const item = await api(`/blocks/${id}`)
    if (generation !== blockSelectionGeneration) return
    await categoryContext.ensure(blockCategorySlugs(item.yaml))
    if (generation !== blockSelectionGeneration) return
    blockSelection.value = item; blockDraft.value = item.yaml; await loadBlockVersions()
  } catch (e) { if (generation === blockSelectionGeneration && page.value === 'library') errorMessage.value = errorText(e) }
}
const blockFields = ['name', 'model', 'function'] as const
const draftBlock = computed(() => {
  try {
    const block = parseHardwareYaml(blockDraft.value)
    return block && typeof block === 'object' && !Array.isArray(block) ? block as Block : null
  } catch { return null }
})
function editBlockField(field: typeof blockFields[number], value: string) {
  if (!libraryEditable.value || !draftBlock.value) return
  blockDraft.value = YAML.stringify({ ...draftBlock.value, [field]: value }, { lineWidth: 0 })
}
function blockDraftCategory() { try { return (parseHardwareYaml(blockDraft.value) as Block)?.category || '' } catch { return '' } }
function blockDraftSubcategory() { try { return (parseHardwareYaml(blockDraft.value) as Block)?.subcategory || '' } catch { return '' } }
function setBlockCategory(category: string, subcategory = '') { const block = parseHardwareYaml(blockDraft.value) as Block; if (!block || typeof block !== 'object') throw new Error(t('invalid')); if (category) block.category = category; else delete block.category; if (subcategory) block.subcategory = subcategory; else delete block.subcategory; blockDraft.value = YAML.stringify(block, { lineWidth: 0 }) }
async function applyBlockCategory(category: string, subcategory = '') { await run(async () => setBlockCategory(category, subcategory)) }
function copyLibraryBlock() { if (!editable.value || !blockSelection.value) return; const yaml = blockDraft.value; newBlock(); newBlockScope.value = 'personal'; blockDraft.value = yaml }
function newBlock() { blockSelectionGeneration++; pendingBlockRestore.value = null; blockSummary.value = ''; pendingSchematic.value = undefined; newBlockScope.value = admin.value ? 'catalog' : 'personal'; blockSelection.value = null; showNewBlock.value = true; blockDraft.value = YAML.stringify({ name: lang.value === 'es' ? 'Nuevo bloque' : 'New block', function: '', model: '', properties: {}, ports: [{ id: 'i2c', label: 'I²C', protocol: 'I2C', direction: 'bidirectional', maxConnections: 1 }] }); blockVersionPages.reset() }
async function saveBlock() {
  if (!libraryEditable.value || busy.value) return
  const selection = blockSelection.value, generation = blockSelectionGeneration, scope = newBlockScope.value
  const file = pendingSchematic.value
  await run(async () => {
    const yaml = YAML.stringify(parseHardwareYaml(blockDraft.value), { lineWidth: 0 })
    await api('/validate', 'POST', { kind: 'block', yaml, scope, blockId: selection?.id })
    const designBlock = file ? await readPendingSchematic(file) : undefined
    if (generation !== blockSelectionGeneration) return
    const body = { yaml, summary: blockSummary.value.trim() || undefined, designBlock }
    const id = selection ? selection.id : (await api('/blocks', 'POST', { ...body, scope })).id
    if (selection) await api(`/blocks/${id}`, 'PUT', { ...body, expectedVersion: selection.latest_version })
    if (generation !== blockSelectionGeneration) return
    pendingSchematic.value = undefined
    showNewBlock.value = false
    blockSummary.value = ''
    void blockCatalog.refresh()
    await loadBasics()
    if (generation === blockSelectionGeneration) await selectBlock(id)
    notice.value = t('saved')
  })
}
async function createCatalogCategory() { await run(async () => { const made = await api('/categories', 'POST', { name: newCategoryName.value, parentId: newCategoryParent.value || null, icon: newCategoryIcon.value, scope: newCategoryScope.value }); newCategoryName.value = ''; newCategoryIcon.value = newCategoryParent.value ? null : ''; await loadBasics(); await categoryContext.ensure([made.slug]); notice.value = t('saved') }) }
async function renameCatalogCategory(category: Category) { await run(async () => { await api(`/categories/${category.id}`, 'PATCH', { name: categoryEdits.value[category.id], icon: categoryIconEdits.value[category.id] }); await loadBasics(); notice.value = t('saved') }) }
async function deleteCatalogCategory(category: Category) { if (!confirm(t('deleteConfirm'))) return; await run(async () => { await api(`/categories/${category.id}`, 'DELETE'); await loadBasics(); notice.value = t('saved') }) }
async function deleteBlock() { if (!libraryEditable.value || !blockSelection.value || !confirm(t('moveToTrashConfirm'))) return; await run(async () => { await api(`/blocks/${blockSelection.value!.id}`, 'DELETE'); void blockCatalog.refresh(); blockSelection.value = null; blockDraft.value = ''; await loadBasics() }) }
async function viewBlockVersion(version: number, preview: () => void) {
  if (!blockSelection.value) return
  await run(async () => {
    const generation = blockSelectionGeneration
    const yaml = await api(`/blocks/${blockSelection.value!.id}/versions/${version}`, 'GET', undefined, true)
    await categoryContext.ensure(blockCategorySlugs(yaml))
    if (generation !== blockSelectionGeneration) return
    blockDraft.value = yaml
    pendingSchematic.value = undefined
    preview()
  })
}
async function compareBlockVersions() { if (!blockSelection.value || blockCompareFrom.value == null || blockCompareTo.value == null) return; await run(async () => { blockDiffText.value = await api(`/blocks/${blockSelection.value!.id}/diff?from=${blockCompareFrom.value}&to=${blockCompareTo.value}`, 'GET', undefined, true) }) }
async function restoreBlockVersion(version: number) { if (!blockSelection.value || !editable.value) return; await run(async () => { const yaml = await api(`/blocks/${blockSelection.value!.id}/versions/${version}`, 'GET', undefined, true); const old = parseHardwareYaml(yaml) as Block; await categoryContext.ensure(blockCategorySlugs(yaml)); const root = rootCategories.value.find(category => category.slug === old.category); const child = old.subcategory ? childCategories(old.category || '').find(category => category.slug === old.subcategory) : null; if (old.category && (!root || (old.subcategory && !child))) { pendingBlockRestore.value = version; restoreCategory.value = root?.slug || ''; restoreSubcategory.value = ''; return } await commitBlockRestore(version) }) }
async function commitBlockRestore(version: number, remap = false) { if (!blockSelection.value) return; const id = blockSelection.value.id; await api(`/blocks/${id}/restore`, 'POST', { version, expectedVersion: blockSelection.value.latest_version, ...(remap ? { category: restoreCategory.value, subcategory: restoreSubcategory.value } : {}) }); pendingBlockRestore.value = null; void blockCatalog.refresh(); await loadBasics(); await selectBlock(id); notice.value = t('saved') }
async function confirmBlockRestore() { if (pendingBlockRestore.value == null || !restoreCategory.value) return; await run(() => commitBlockRestore(pendingBlockRestore.value!, true)) }

async function manageUsers(action?: () => Promise<void>) {
  if (!admin.value || busy.value || usersLoading.value) return
  const actor = actorKey(); busy.value = true; errorMessage.value = ''; notice.value = ''
  try { if (action) await action(); if (actor === actorKey()) await userPages.first() }
  catch(e) { if (actor === actorKey()) errorMessage.value = errorText(e) }
  finally { if (actor === actorKey()) busy.value = false }
}
async function openUsers() { if (!admin.value) return; page.value = 'users'; await manageUsers() }
async function moreUsers() {
  if (!admin.value || busy.value || usersLoading.value) return
  const actor = actorKey(); errorMessage.value = ''
  try { await userPages.more() } catch(e) { if (actor === actorKey()) errorMessage.value = errorText(e) }
}
async function createUser(data: { email: string; password: string; role: Role }, onCreated: () => void) {
  await manageUsers(async () => {
    await api('/users', 'POST', data)
    onCreated()
  })
}
async function setRole(id: string, role: string) { await manageUsers(async () => { await api(`/users/${id}`, 'PATCH', { role }) }) }
async function changeAccess(id: string, action: AccountAction) {
  await manageUsers(async () => {
    if (action === 'deleteUser') await api(`/users/${id}`, 'DELETE')
    else await api(`/users/${id}/${action === 'reopenAccount' ? 'reopen' : 'reactivate'}`, 'POST')
  })
}
function openAi() { showInspector(); panel.value = 'ai' }
async function locateVoltage(target: VoltageTarget) {
  const node = getNodes.value.find(n => n.id === target.node)
  if (!node) return
  clearSelection()
  addSelectedElements([node])
  selectedNode.value = target.node
  panel.value = 'properties'
  showInspector()
  await nextTick()
  void fitView({ nodes: [target.node], padding: 0.35, maxZoom: 1 })
  const rows = document.querySelectorAll<HTMLDetailsElement>('#editor-inspector .port-compat')
  const row = Array.from(rows).find(el => el.dataset.port === target.id)
  if (!row) return
  row.open = true
  row.querySelector('summary')?.focus({ preventScroll: true })
  row.scrollIntoView({ block: 'start', inline: 'nearest' })
}
function selectAiNode(id: string) { if (smallScreen.value) closePanels(); selectedNode.value = id; selectedEdge.value = null; fitView({ nodes: [id], padding: 0.5, maxZoom: 1 }) }
function openSettings() { page.value = 'settings' }

onUnmounted(() => { blockCatalog.reset(); window.removeEventListener('sugar:session-expired', handleSessionExpired) })
function closeRegistration(complete = false) { verificationToken.value = ''; registrationOpen.value = false; notice.value = complete ? t('registrationComplete') : ''; errorMessage.value = '' }
function closeRecovery(kind?: 'reset' | 'email_change') { accountAction.value = null; recoveryOpen.value = false; notice.value = kind ? t(kind === 'reset' ? 'recoveryComplete' : 'emailChangeComplete') : ''; errorMessage.value = '' }
async function loadLoginOptions() {
  const enabled = (path: string) => api(path).then(result => !!result.enabled).catch(() => false)
  const [registration, recovery, providers] = await Promise.all([enabled('/registration'), enabled('/recovery'),
    api('/auth/external').then(result => enabledExternal(result.providers)).catch(() => [])])
  registrationEnabled.value = registration
  recoveryEnabled.value = recovery
  externalProviders.value = providers
}

// Opening or leaving an access form replaces the focused button, so move the focus to the new heading.
// A heading doesn't open the virtual keyboard. The MFA form focuses its own code field.
const loginCard = ref<HTMLElement>()
watch(() => mfaChallenge.value ? 'mfa' : external.value ? 'external' : recoveryOpen.value ? 'recovery' : registrationOpen.value ? 'registration' : 'signIn', () => {
  loginCard.value?.querySelector<HTMLElement>('h1[tabindex]')?.focus()
}, { flush: 'post' })

// Only the sign-in screen needs these options, including after logout or session expiry.
watch(() => startup.value === 'ready' && !user.value, signedOut => {
  if (signedOut && !registrationOpen.value && !recoveryOpen.value) void loadLoginOptions()
})

// History state survives reloads but stays local to this tab and navigation entry.
watch([startup, page, () => user.value?.id, () => project.value?.id], () => {
  if (startup.value !== 'ready') return
  const state = { ...history.state }
  if (page.value === 'editor' && user.value && project.value) {
    state.sugarEditor = { owner: user.value.id, id: project.value.id }
  } else if (state.sugarEditor) {
    delete state.sugarEditor
  } else return
  history.replaceState(state, '')
})

async function restoreEditor(owner: string, target: unknown = history.state?.sugarEditor) {
  const saved = returnTarget(target)
  if (saved?.owner !== owner) return
  try {
    await loadEditor(saved.id, true)
  } catch (error) {
    const status = (error as { status?: number }).status
    if (status !== 403 && status !== 404) throw error
    // The project was removed or access was revoked. The ready watcher clears the entry.
    page.value = 'projects'
  }
}

async function restoreSession() {
  startup.value = 'checking'
  try {
    user.value = await api('/me', 'GET', undefined, false, AbortSignal.timeout(15000))
    await loadBasics()
    if (user.value && (githubCallback.value || linkReturn.value)) page.value = 'settings'
    else if (user.value && !privacyOpen.value && !await openLinkedProject()) await restoreEditor(user.value.id)
  } catch (error) {
    // A network or data-loading failure doesn't mean the session has expired.
    if ((error as { status?: number }).status !== 401) {
      startup.value = 'failed'
      return
    }
    // The ready watcher clears this entry, so keep it for an external sign-in.
    accessTarget.value = returnTarget(history.state?.sugarEditor) || accessTarget.value
    if (githubCallback.value) {
      githubCallback.value = null
      errorMessage.value = githubText(publicLanguage.value, 'session')
    }
    if (linkReturn.value) {
      linkReturn.value = null
      errorMessage.value = t('accessSession')
    }
  }
  startup.value = 'ready'
}

onMounted(async () => {
  if (unsubscribeToken) return
  const store = draftStore()
  if (store) purgeExpiredDrafts(store)
  window.addEventListener('sugar:session-expired', handleSessionExpired)
  if (accountAction.value || verificationToken.value) {
    await loadLoginOptions()
    if (accountAction.value) recoveryOpen.value = true
    else registrationOpen.value = true
    startup.value = 'ready'
    return
  }
  if (externalEntry && !linkReturn.value) {
    openExternal(externalEntry)
    startup.value = 'ready'
    return
  }
  if (await loadSharedProject()) return
  await restoreSession()
})
</script>

<template>
  <div class="app-shell" :class="user?.theme || 'light'">
    <main v-if="unsubscribeToken" class="login-screen">
      <div class="login-card sugar-ui"><NewsPreferences :language="publicLanguage" :token="unsubscribeToken" /></div>
    </main>
    <PrivacyHelp v-else-if="privacyOpen" :language="lang" @close="closePrivacy" />
    <div v-else-if="sharedProject || shareError" class="shared-screen">
      <header class="shared-header"><div><div class="brand-lockup shared-brand"><CubeIcon class="brand-cube" aria-hidden="true" /><span>Sugar</span></div><div class="eyebrow">{{ t('sharedProject') }}</div><h1>{{ sharedProject?.name || t('linkUnavailable') }}</h1><p v-if="sharedProject">{{ t('creator') }}: {{ sharedProject.creator || t('sugarUser') }} · {{ t('revision') }} {{ sharedProject.revision }} · {{ sharedProject.visibility === 'public' ? t('public') : t('private') }}</p><p v-else>{{ shareError }}</p></div><div class="header-actions"><button v-if="sharedProject" class="secondary" @click="download(`${sharedProject.name}.yaml`, sharedProject.yaml || '', 'text/yaml')">↓ YAML</button><a class="secondary" href="/">{{ t('openApp') }}</a><HelpLink topic="viewer" :language="lang" variant="text" /></div></header>
      <div v-if="sharedProject" class="shared-canvas"><VueFlow :nodes="sharedNodes" :edges="sharedEdges" @node-click="sharedSelection=$event.node.id" @pane-click="sharedSelection=null" :nodes-draggable="false" :nodes-connectable="false" :elements-selectable="false" fit-view-on-init><Background :pattern-color="(user?.theme || 'light') === 'light' ? '#D1D5DB' : '#353A45'" :gap="16" :size="1" /><CanvasControls :language="lang" /><template #edge-routed="edgeProps"><RoutedEdge :language="lang" v-bind="edgeProps" :voltage-check="sharedVoltages?.edges.get(edgeProps.id)" /></template><template #node-annotation="{ data }"><BoardAnnotation :annotation="data.annotation" :block="data.block" /></template><template #node-hardware="{ data, id }"><div class="hardware-node"><div class="node-header" :class="{ 'has-custom-color': !!safeHexColor(data.block.color) }" :style="headerStyle(data.block.color)"><span class="node-symbol"><BlockSymbol :block="data.block" :icons="sharedProject.category_icons || {}" class="icon-node" /></span><strong>{{ data.block.name }}</strong><span v-if="data.block.design_block_kicad || hasNotes(data.block) || outdatedVersion(data.libraryId, data.libraryVersion, latestVersions)" class="node-badges"><SchematicDownload :url="data.block.design_block_kicad" :language="lang" :share-token="sharedSchematicToken" badge /><span v-if="hasNotes(data.block)" class="node-badge notes" role="img" :aria-label="t('blockHasNotes').replace('{preview}', notePreview(data.block))" :title="t('blockHasNotes').replace('{preview}', notePreview(data.block))"><ChatBubbleLeftEllipsisIcon class="ui-icon" aria-hidden="true" /></span><span v-if="outdatedVersion(data.libraryId, data.libraryVersion, latestVersions)" class="node-badge outdated" role="img" :aria-label="t('blockOutdated').replace('{current}', String(data.libraryVersion)).replace('{latest}', String(outdatedVersion(data.libraryId, data.libraryVersion, latestVersions)))" :title="t('blockOutdated').replace('{current}', String(data.libraryVersion)).replace('{latest}', String(outdatedVersion(data.libraryId, data.libraryVersion, latestVersions)))"><ArrowUpCircleIcon class="ui-icon" aria-hidden="true" /></span></span></div><div class="node-model">{{ data.block.model || data.block.function }}</div>
                  <NodeProperties :properties="data.block.properties" :keys="data.visibleProperties" />
                  <NodePort :language="lang" :reading="sharedVoltages?.port(id, port.id)" v-for="port in data.block.ports" :key="port.id" :port="port" /></div></template></VueFlow>
        <aside v-if="sharedNode && !sharedNode.data.annotation && sharedVoltages" class="embed-details" :aria-label="t('blockProperties')">
          <button class="icon-button" :aria-label="t('embedClose')" @click="sharedSelection=null"><XMarkIcon class="ui-icon" /></button>
          <h2>{{ sharedNode.data.block.name }}</h2>
          <VoltageDetails :key="sharedNode.id" :node="{ ...sharedNode, block: sharedNode.data.block }" :graph="sharedVoltages" :language="lang" />
        </aside>
        <div v-if="!sharedNodes.length" class="canvas-hint"><CpuChipIcon class="ui-icon icon-empty" aria-hidden="true" /><p>{{ t('noBlocks') }}</p></div></div>
    </div>
    <main v-else-if="startup !== 'ready'" class="startup-screen">
      <div v-if="startup === 'checking'" class="startup-indicator" role="status">
        <CubeIcon class="brand-cube" aria-hidden="true" />
        {{ t('loadingSugar') }}
      </div>
      <template v-else>
        <p role="alert">{{ t('startupFailed') }}</p>
        <button class="primary" @click="restoreSession">{{ t('retry') }}</button>
      </template>
    </main>
    <main v-else-if="!user" class="login-screen">
      <div ref="loginCard" class="login-card sugar-ui">
        <header class="login-header">
          <div class="brand-lockup"><CubeIcon class="brand-cube" aria-hidden="true" /><span>Sugar</span></div>
          <div class="flex gap-1" role="group" :aria-label="t('language')">
            <UButton v-for="(name, locale) in { es: 'Español', en: 'English' }" :key="locale" :lang="locale" class="min-h-11 px-3"
              :aria-pressed="publicLanguage === locale" :color="publicLanguage === locale ? 'primary' : 'neutral'"
              :variant="publicLanguage === locale ? 'soft' : 'ghost'" @click="publicLanguage = locale">{{ name }}</UButton>
          </div>
        </header>
        <MfaLoginForm v-if="mfaChallenge" :language="publicLanguage" :challenge="mfaChallenge" @complete="completeMfaSignIn" @cancel="mfaChallenge=undefined; external=undefined; errorMessage=''; notice=''" />
        <ExternalAccess v-else-if="external" :key="external.id" :flow="external" :providers="externalProviders" :target="accessTarget" v-model:language="publicLanguage" @cancel="external=undefined" />
        <AccountRecoveryForm v-else-if="recoveryOpen" :language="publicLanguage" :kind="accountAction?.kind || 'request'" :token="accountAction?.token || ''" :enabled="recoveryEnabled" @cancel="closeRecovery()" @complete="closeRecovery" />
        <RegistrationForm v-else-if="registrationOpen" :language="publicLanguage" :token="verificationToken" :enabled="registrationEnabled" :providers="externalProviders" :target="accessTarget" @cancel="closeRegistration()" @complete="closeRegistration(true)" />
        <template v-else>
          <h1 tabindex="-1">{{ t('welcome') }}</h1>
          <p>{{ t('welcomeSub') }}</p>
          <form class="form-stack" @submit.prevent="signIn">
            <TextField v-model="loginEmail" :label="t('email')" type="email" autocomplete="username" required />
            <TextField v-model="loginPassword" :label="t('password')" type="password" autocomplete="current-password" required />
            <UButton type="submit" block class="min-h-11" :disabled="busy">{{ t('signIn') }}</UButton>
          </form>
          <ExternalProviders v-if="externalProviders.length" divider :language="publicLanguage" :providers="externalProviders" :target="accessTarget" />
        </template>
        <p v-if="notice" role="status">{{ notice }}</p>
        <div v-if="errorMessage" class="message error" role="alert">{{ errorMessage }}</div>
        <div v-if="!mfaChallenge && !external && !recoveryOpen && !registrationOpen && (recoveryEnabled || registrationEnabled)" class="login-actions">
          <UButton v-if="recoveryEnabled" variant="link" class="min-h-11" @click="recoveryOpen=true; notice=''; errorMessage=''">{{ t('forgotPassword') }}</UButton>
          <UButton v-if="registrationEnabled" variant="link" class="min-h-11" @click="registrationOpen=true; notice=''; errorMessage=''">{{ t('createAccount') }}</UButton>
        </div>
        <footer class="login-footer">
          <HelpLink topic="access" :language="publicLanguage" variant="text" />
          <UButton variant="link" class="min-h-11" @click="openPrivacy">{{ t('privacyHelp') }}</UButton>
        </footer>
      </div>
    </main>
    <template v-else>
      <a class="skip-link" href="#main-content" @click.prevent="focusMain">{{ t('skipToContent') }}</a>
      <header class="sugar-topbar" :class="{ 'board-header': page === 'editor' }" @keydown.esc="closeMenus">
        <button v-if="compact" class="nav-toggle" :aria-label="t('showSidebar')" aria-haspopup="dialog" @click="navigation?.showModal()">
          <Bars3Icon class="size-6" aria-hidden="true" />
        </button>
        <button class="brand-lockup" aria-label="Sugar" @click="page='projects'; loadBasics()"><CubeIcon class="brand-cube" aria-hidden="true" /><span>Sugar</span></button>
        <NewsBell :key="user.id" :language="lang" @open-project="openNoticeProject" />
        <div v-if="page==='editor' && project" class="sugar-project-toolbar">
          <div class="project-identity">
            <div class="breadcrumb">
              <button @click="page='projects'; loadBasics()">{{ t('projects') }}</button><span>/</span>
              <strong :title="diagram.name">{{ diagram.name }}</strong>
            </div>
            <details v-if="editable" ref="saveMenu" class="board-save">
              <summary class="save-cloud" :data-state="saveState" :title="saveLabel" :aria-label="saveLabel">
                <svg viewBox="0 0 32 28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9 24a7 7 0 0 1-1.6-13.8A9 9 0 0 1 25 11a6.6 6.6 0 0 1-1.6 13Z"/>
                  <path v-if="saveState === 'projectSaved'" d="m11.5 14.5 3.2 3.2 6-6.4"/>
                  <path v-else-if="saveState === 'savingProject'" class="save-spin" d="M16 10a4.5 4.5 0 1 1-4.5 4.5"/>
                  <path v-else-if="saveState === 'saveFailed' || saveState === 'revisionConflict'" d="M16 10v5m0 4v.1"/>
                  <path v-else d="M16 19v-9m-4 4 4-4 4 4"/>
                </svg>
              </summary>
              <form @submit.prevent="closeMenus(); saveProject()">
                <strong>{{ diagram.name }} · v{{ project.revision }}</strong>
                <div class="save-description" :data-state="saveState">{{ t(saveState) }}</div>
                <label>{{ t('summary') }}<input v-model="changeSummary" :placeholder="t('optionalSummary')" /></label>
                <button class="primary wide" :disabled="busy || savingProject || yamlDirty || !!pendingDraft || !!saveConflict">{{ t('save') }}</button>
                <HelpLink topic="drafts" :language="lang" variant="text" />
              </form>
            </details>
            <span v-if="editable" class="sr-only" role="status" aria-atomic="true">{{ t(saveState) }}</span>
            <RevisionNotice :language="lang" :remote="newerRevision" :denied="accessDenied" :updated="syncedRevision" :busy="busy" @sync="syncRevision" @download="downloadMineAfterConflict" />
            <span class="revision-pill">v{{ project.revision }}</span>
            <ProjectTeam v-if="!smallScreen" :key="teamKey" class="header-team" :project-id="project.id" :me="user.id" :language="lang" :limit="4" />
          </div>
          <div class="header-actions">
            <button class="secondary shortcut-trigger" :title="t('keyboardShortcuts') + ' (?)'" :aria-label="t('keyboardShortcuts')" @click="showShortcuts"><QuestionMarkCircleIcon class="ui-icon" aria-hidden="true" /></button>
            <button class="secondary" :aria-expanded="!paletteCollapsed" aria-controls="block-palette" :title="t('blocks')" :aria-label="paletteCollapsed ? t('showBlocks') : t('hideBlocks')" @click="togglePalette">
              <CubeIcon class="ui-icon" aria-hidden="true" /><span>{{ t('blocks') }}</span>
            </button>
            <button class="secondary" aria-controls="editor-inspector" :aria-expanded="!inspectorCollapsed" :aria-label="t(inspectorCollapsed ? 'showInspector' : 'hideInspector')" :title="t(inspectorCollapsed ? 'showInspector' : 'hideInspector')" @click="inspectorCollapsed ? showInspector() : inspectorCollapsed = true">
              <ViewColumnsIcon class="ui-icon" aria-hidden="true" /><span>{{ t('tools') }}</span>
            </button>
            <button class="secondary ai-trigger" :aria-label="t('aiReview')" :title="t('aiReview')" :aria-expanded="!inspectorCollapsed && panel === 'ai'" @click="!inspectorCollapsed && panel === 'ai' ? closePanels() : openAi()">
              <SparklesIcon class="ui-icon" aria-hidden="true" /><span>{{ t('ai') }}</span>
            </button>
            <details ref="exportMenu" class="board-exports">
              <summary class="secondary" :aria-label="t('exportProject')" :title="t('exportProject')"><ArrowDownTrayIcon class="ui-icon" aria-hidden="true" /><span>{{ t('exportProject') }}</span></summary>
              <div @click="closeMenus">
                <button @click="exportYaml">{{ t('export') }}</button>
                <button @click="exportImage('svg')">{{ t('svg') }}</button>
                <button @click="exportImage('png')">{{ t('png') }}</button>
                <HelpLink topic="export" :language="lang" variant="text" />
              </div>
            </details>
          </div>
        </div>
        <span v-else-if="page !== 'projects'" class="topbar-caption">{{ t('welcomeSub') }}</span></header>
      <div class="workspace-shell">
      <component :is="compact ? 'dialog' : 'aside'" ref="navigation" class="sidebar transition-[width] duration-200"
        :class="compact ? 'mobile-nav' : sidebarCollapsed ? 'collapsed' : 'expanded'" :aria-label="t('workspace')"
        @click.self="onBackdropClick">
        <div v-if="compact" class="flex items-center justify-between px-4 py-2">
          <strong>Sugar</strong>
          <button class="nav-toggle" :aria-label="t('hideSidebar')" @click="closeNavigation"><XMarkIcon class="size-6" aria-hidden="true" /></button>
        </div>
        <div v-else class="rail-controls"><button class="sidebar-toggle" :title="sidebarCollapsed ? t('showSidebar') : t('hideSidebar')" :aria-label="sidebarCollapsed ? t('showSidebar') : t('hideSidebar')" @click="sidebarCollapsed=!sidebarCollapsed"><SidebarToggleIcon :open="!sidebarCollapsed" class="ui-icon" /></button></div>
        <nav @click="onNavigationClick"><button :class="{ active: page === 'projects' || page === 'editor' }" @click="page='projects'; loadBasics()"><span><FolderIcon class="ui-icon" aria-hidden="true" /></span>{{ t('projects') }}</button><button :class="{ active: page === 'library' }" @click="openLibrary"><span><CubeIcon class="ui-icon" aria-hidden="true" /></span>{{ t('library') }}</button><button :class="{ active: page === 'gallery' }" @click="openGallery"><span><PhotoIcon class="ui-icon" aria-hidden="true" /></span>{{ t('gallery') }}</button><button v-if="accountEditable" :class="{ active: page === 'trash' }" @click="page='trash'"><span><TrashIcon class="ui-icon" aria-hidden="true" /></span>{{ t('trash') }}</button><button v-if="admin" :class="{ active: page === 'users' }" @click="openUsers"><span><UsersIcon class="ui-icon" aria-hidden="true" /></span>{{ t('users') }}</button><button :class="{ active: page === 'settings' }" @click="openSettings"><span><Cog6ToothIcon class="ui-icon" aria-hidden="true" /></span>{{ t('settings') }}</button><HelpLink topic="home" :language="lang" variant="nav" /></nav>
        <div class="sidebar-foot"><AuthorAvatar style="--avatar-size: 36px" :name="user.display_name || user.email[0]" :image="profilePhoto" /><div><strong :title="user.email">{{ user.display_name || user.email }}</strong><small>{{ user.role }}</small></div><button class="icon-button" :title="t('signOut')" :aria-label="t('signOut')" @click="signOut"><ArrowRightStartOnRectangleIcon class="ui-icon" aria-hidden="true" /></button></div>
      </component>
      <main id="main-content" tabindex="-1" class="main-area" :class="{'editor-main': page === 'editor' && project}">
        <div v-if="errorMessage" class="floating-message error" role="alert" aria-live="assertive"><span class="notice-icon" aria-hidden="true"><ExclamationCircleIcon class="ui-icon" /></span><div><strong>{{ t('errorTitle') }}</strong><p>{{ errorMessage }}</p></div><button :aria-label="t('close')" @click="errorMessage=''"><XMarkIcon class="ui-icon" aria-hidden="true" /></button></div><div v-if="notice" class="floating-message success" role="status"><CheckCircleIcon class="ui-icon" aria-hidden="true" /> {{ notice }} <button :aria-label="t('close')" @click="notice=''"><XMarkIcon class="ui-icon" aria-hidden="true" /></button></div>
        <section v-if="page === 'projects'" class="projects-page">
          <header class="page-header"><div><div class="page-breadcrumb"><span>{{ t('workspace') }}</span><span aria-hidden="true">/</span><span aria-current="page">{{ t('projects') }}</span></div><h1>{{ t('projects') }}</h1><p>{{ t('welcomeSub') }}</p><HelpLinks :topics="['start', 'projects', 'previews', 'lifecycle']" :language="lang" /></div><div class="header-actions"><button v-if="editable" class="secondary" @click="importInput?.click()"><ArrowUpTrayIcon class="ui-icon" aria-hidden="true" /> {{ t('import') }}</button><input ref="importInput" type="file" accept=".yaml,.yml,text/yaml" hidden @change="importProject(($event.target as HTMLInputElement).files?.[0])"><button v-if="projects.length" class="secondary" :aria-expanded="showGuide" @click="showGuide=!showGuide"><BookOpenIcon class="ui-icon" aria-hidden="true" /> {{ t('gettingStarted') }}</button><button v-if="editable" class="primary" :aria-expanded="showNewProject" @click="showNewProject=!showNewProject"><PlusIcon class="ui-icon" aria-hidden="true" /> {{ t('newProject') }}</button></div></header>
          <form v-if="showNewProject" class="new-project sugar-ui" @submit.prevent="busy || createProject()">
            <TextField ref="projectNameInput" v-model="newProjectName" :label="t('name')" />
            <SelectField v-model="newProjectTemplate" :label="t('projectTemplate')" :items="templateIds.map(id => ({ value: id, label: templateInfo(id, lang).name }))" />
            <div class="flex flex-wrap gap-2">
              <UButton type="submit" class="min-h-11" :aria-disabled="busy">{{ t('create') }}</UButton>
              <UButton color="neutral" variant="outline" class="min-h-11" @click="showNewProject=false">{{ t('cancel') }}</UButton>
            </div>
          </form>
          <div class="project-scopes" role="group" :aria-label="t('projects')">
            <button v-for="scope in projectScopes.filter(item => admin || item.id !== 'others')" :key="scope.id"
              type="button" :aria-pressed="scope.id === projectScope" :aria-disabled="busy" @click="switchProjects(scope.id)">
              <component :is="scope.icon" class="ui-icon" aria-hidden="true" />{{ t('scope_' + scope.id) }}
            </button>
          </div>
          <p v-if="projectScope === 'others'" class="hint project-admin-note">{{ t('otherProjectsHint') }}</p>
          <CollectionControls :search-label="t('projectSearch')" :language="lang" :mode="projectView" :filters="projectFilters" :busy="busy || projectsLoading" @mode="projectView=$event" @apply="applyCollectionFilters('projects', $event)" />
          <GettingStarted v-if="(projectScope === 'mine' && !projects.length && !hasProjectFilters && !projectsLoading) || showGuide" :language="lang" :editable="editable" :busy="busy" @create="createFromTemplate" />

                    <div v-if="projectView === 'grid'" class="project-grid"><article v-for="p in projects" :key="p.id" class="project-card" @click="openProject(p.id)">
                    <ProjectThumbnail :key="p.revision + ':' + p.visibility" :id="p.id" :revision="p.revision" :visibility="p.visibility" />
                    <div class="project-card-top">
                      <h2><button @click.stop="openProject(p.id)">{{ p.name }}</button></h2>
                      <button type="button" class="project-favorite" :aria-label="t('projectFavorite') + ': ' + p.name"
                        :aria-pressed="p.favorite" :title="t(p.favorite ? 'removeProjectFavorite' : 'addProjectFavorite')"
                        :aria-disabled="busy || projectsLoading" @click.stop="toggleProjectFavorite(p)">
                        <StarIcon class="ui-icon" aria-hidden="true" />
                      </button>
                    </div>
                    <p>{{ t('creator') }} · {{ p.creator || t('sugarUser') }}</p>
                    <ProjectUpdates v-if="p.block_updates" :updates="p.block_updates" :language="lang" />
                    <div class="project-meta"><span class="version-badge">v{{ p.revision }}</span><time :datetime="p.updated_at" :title="t('modifiedAt')">{{ collectionDate(p.updated_at) }}</time><span class="project-visibility"><GlobeAltIcon v-if="p.visibility === 'public'" class="ui-icon" aria-hidden="true" /><LockClosedIcon v-else class="ui-icon" aria-hidden="true" />{{ t(p.visibility) }}</span></div>
                    <div class="card-bottom"><button class="link-button" :aria-label="t('projectSettings') + ': ' + p.name" @click.stop="openProjectWithSettings(p.id)"><Cog6ToothIcon class="ui-icon" aria-hidden="true" /> {{ t('projectSettings') }}</button><button v-if="admin || (accountEditable && p.created_by === user.id)" class="text-danger" :aria-label="t('moveToTrash') + ': ' + p.name" :title="t('moveToTrash')" @click.stop="deleteProject(p.id)"><TrashIcon class="ui-icon" aria-hidden="true" /></button><span v-else><ArrowTopRightOnSquareIcon class="ui-icon" aria-hidden="true" /></span></div></article></div>
          <div v-else-if="projects.length" class="collection-table-wrap projects-table"><table class="collection-table">
            <caption class="sr-only">{{ t('projects') }}</caption>
            <thead><tr><th scope="col"><span class="sr-only">{{ t('projectFavorite') }}</span></th>
              <CollectionSortHeader field="name" :label="t('name')" :filters="projectFilters" :busy="busy || projectsLoading" @sort="sortCollectionBy('projects', $event)" />
              <CollectionSortHeader field="created" :label="t('createdAt')" :filters="projectFilters" :busy="busy || projectsLoading" @sort="sortCollectionBy('projects', $event)" />
              <CollectionSortHeader field="modified" :label="t('modifiedAt')" :filters="projectFilters" :busy="busy || projectsLoading" @sort="sortCollectionBy('projects', $event)" />
              <CollectionSortHeader field="size" :label="t('size')" :filters="projectFilters" :busy="busy || projectsLoading" @sort="sortCollectionBy('projects', $event)" />
              <th scope="col">{{ t('actions') }}</th></tr></thead>
            <tbody><tr v-for="p in projects" :key="p.id">
              <td><button type="button" class="project-favorite" :aria-label="t('projectFavorite') + ': ' + p.name" :aria-pressed="p.favorite"
                :title="t(p.favorite ? 'removeProjectFavorite' : 'addProjectFavorite')" :aria-disabled="busy || projectsLoading" @click="toggleProjectFavorite(p)"><StarIcon class="ui-icon" aria-hidden="true" /></button></td>
              <td><button class="link-button collection-name" @click="openProject(p.id)">{{ p.name }}</button><small>{{ t('revision') }} {{ p.revision }} · {{ t(p.visibility === 'public' ? 'public' : 'private') }}</small>
                <ProjectUpdates v-if="p.block_updates" :updates="p.block_updates" :language="lang" />
              </td>
              <td :data-label="t('createdAt')"><time :datetime="p.created_at">{{ collectionDate(p.created_at) }}</time></td>
              <td :data-label="t('modifiedAt')"><time :datetime="p.updated_at">{{ collectionDate(p.updated_at) }}</time></td>
              <td :data-label="t('size')" class="collection-size">{{ formatBytes(p.size_bytes, lang) }}</td>
              <td><div class="header-actions"><button class="link-button" :aria-label="t('projectSettings') + ': ' + p.name" @click="openProjectWithSettings(p.id)">{{ t('projectSettings') }}</button>
                <button v-if="admin || (accountEditable && p.created_by === user.id)" class="text-danger" :aria-label="t('moveToTrash') + ': ' + p.name" @click="deleteProject(p.id)">{{ t('moveToTrash') }}</button></div></td>
            </tr></tbody>
          </table></div>
          <p v-if="projectsLoading" class="collection-feedback" role="status">{{ t('collectionLoading') }}</p>
          <div v-else-if="!projects.length && hasProjectFilters" class="collection-empty sugar-ui">
            <p role="status">{{ t('collectionEmpty') }}</p>
            <UButton color="neutral" variant="outline" class="min-h-11" @click="applyCollectionFilters('projects', emptyCollectionFilters())">{{ t('clearFilters') }}</UButton>
          </div>
          <p v-else-if="!projects.length && projectScope !== 'mine'" class="collection-empty hint" role="status">{{ t('empty_' + projectScope) }}</p>
          <div class="project-pagination sugar-ui">
            <p class="hint" role="status">{{ t('projectsLoaded').replace('{count}', String(projects.length)) }}</p>
            <UButton v-if="projectsCursor" color="neutral" variant="outline" class="min-h-11" :aria-disabled="busy || projectsLoading" @click="moreProjects">{{ t('loadMoreProjects') }}</UButton>
          </div>
        </section>
        <template v-else-if="page === 'editor' && project">
          <ShortcutDialog ref="shortcuts" :language="lang" />
          <DraftNotices :language="lang" :draft="pendingDraft" :revision="project.revision" :conflict="saveConflict" :busy="busy" :unapplied="yamlDirty" @resolve="openResolution" @cancel="cancelSync" @recover="recoverDraft" @discard="discardDraft" @keep-mine="keepMineAfterConflict" @load-server="loadServerAfterConflict" @download-mine="downloadMineAfterConflict" />
          <ConflictResolver v-if="resolution" :language="lang" :open="resolving" :resolution="resolution" :busy="busy" :me="user.display_name" :notice="resolutionNotice" :refused="resolutionRefused" :error="errorMessage"
            @decide="decideConflict" @close="closeResolution" @save="confirmResolution(true)" @review="confirmResolution(false)" @download="downloadMineAfterConflict" @locate="locateConflict" />
          <div ref="editorLayout" class="editor-layout" @keydown.esc="closePanels" :class="{ 'palette-hidden': paletteCollapsed, 'inspector-hidden': inspectorCollapsed, 'panel-resizing': panelResizing }" :style="{'--yaml-panel-width': panelWidth + 'px'}"><button v-if="smallScreen && (!paletteCollapsed || !inspectorCollapsed)" class="board-scrim" :aria-label="t('close')" @click="closePanels"></button>
            <aside id="block-palette" class="palette"><div class="section-heading"><h3>{{ t('blocks') }}</h3><HelpLink topic="catalog" :language="lang" /><span>{{ blocks.length }}</span></div><p class="hint">{{ t('dragHint') }}</p><BlockCatalogStatus :count="blocks.length" :status="catalogStatus" :failure="catalogFailure" :language="lang" @retry="blockCatalog.load" @refresh="blockCatalog.refresh" /><BlockCatalog :items="blocks" :complete="catalogStatus === 'complete'" :categories="categories" mode="palette" :editable="editable" :language="lang" @add="addCatalogBlock" @dragstart="dragStart" /><CategoryPagesControl :cursor="categoriesCursor" :loading="busy || categoriesLoading" :count="categories.length" :language="lang" @more="moreCategories" /></aside>
            <div ref="board" class="canvas" :class="{ 'is-panning': panning, 'extending-selection': multiSelectionActive }" tabindex="-1" @click.capture="focusBoardSelection" @keydown.capture="onBoardKey" @dragover.prevent @drop="dropBlock"><VueFlow :min-zoom="0.05" :multi-selection-key-code="selectionModifiers" selection-key-code="Shift" @selection-end="finishAreaSelection" v-model:nodes="flowNodes" v-model:edges="flowEdges" :nodes-draggable="editable" :nodes-connectable="editable" :elements-selectable="true" :delete-key-code="null" :fit-view-on-init="syncedRevision === null" @nodes-initialized="focusInsertedNode" @connect="connect" @node-click="inspectSelection($event.node.id, 'node')" @edge-click="inspectSelection($event.edge.id, 'edge')" @pane-click="selectedNode=null; selectedEdge=null" @nodes-change="changes => onCanvasSelect(changes, 'node')" @edges-change="changes => onCanvasSelect(changes, 'edge')"><Background :pattern-color="(user?.theme || 'light') === 'light' ? '#D1D5DB' : '#353A45'" :gap="16" :size="1" /><CanvasControls :language="lang" /><template #edge-routed="edgeProps"><RoutedEdge :language="lang" v-bind="edgeProps" :voltage-check="voltages?.edges.get(edgeProps.id)" /></template><template #node-annotation="{ id, data, selected: active }">
                  <BoardAnnotation :annotation="data.annotation" :block="data.block" :active="active && canChangeVisibility && !data.locked"
                    :signature="data.annotation.showAuthor ? textSignature(data.annotation, textPeople, t('projectMember')) : undefined" @resize="updateAnnotation(id, $event)" />
                </template><template #node-hardware="{ data, id }"><div class="hardware-node"><div class="node-header" :class="{ 'has-custom-color': !!safeHexColor(data.block.color) }" :style="headerStyle(data.block.color)"><span class="node-symbol"><BlockSymbol :block="data.block" :icons="categoryIconMap" class="icon-node" /></span><strong>{{ data.block.name }}</strong><span v-if="data.groupId || data.locked || data.block.design_block_kicad || hasNotes(data.block) || outdatedVersion(data.libraryId, data.libraryVersion, latestVersions)" class="node-badges">
                  <span v-if="data.groupId" class="node-badge" :title="lang === 'es' ? 'Agrupado' : 'Grouped'"><ViewColumnsIcon class="ui-icon" /></span>
                  <span v-if="data.locked" class="node-badge" :title="lang === 'es' ? 'Posición bloqueada' : 'Position locked'"><LockClosedIcon class="ui-icon" /></span>
                  <SchematicDownload :url="data.block.design_block_kicad" :language="lang" badge /><span v-if="hasNotes(data.block)" class="node-badge notes" role="img" :aria-label="t('blockHasNotes').replace('{preview}', notePreview(data.block))" :title="t('blockHasNotes').replace('{preview}', notePreview(data.block))"><ChatBubbleLeftEllipsisIcon class="ui-icon" aria-hidden="true" /></span><span v-if="outdatedVersion(data.libraryId, data.libraryVersion, latestVersions)" class="node-badge outdated" role="img" :aria-label="t('blockOutdated').replace('{current}', String(data.libraryVersion)).replace('{latest}', String(outdatedVersion(data.libraryId, data.libraryVersion, latestVersions)))" :title="t('blockOutdated').replace('{current}', String(data.libraryVersion)).replace('{latest}', String(outdatedVersion(data.libraryId, data.libraryVersion, latestVersions)))"><ArrowUpCircleIcon class="ui-icon" aria-hidden="true" /></span></span></div><div class="node-model">{{ data.block.model || data.block.function }}</div>
                  <NodeProperties :properties="data.block.properties" :keys="data.visibleProperties" />
                  <NodePort :language="lang" :reading="voltages?.port(id, port.id)" v-for="port in data.block.ports" :key="port.id" :port="port" /></div></template></VueFlow>
              <ProjectTeam v-if="smallScreen" :key="teamKey" class="board-team" :project-id="project.id" :me="user.id" :language="lang" :limit="3" /><VoltageReport :key="project.id" :graph="voltages" :doc="diagram" :language="lang" @locate="locateVoltage" />
              <AnnotationTools v-if="editable && project" :key="project.id" :t="t" :disabled="!canChangeVisibility" :request="api"
                :upload="storeGalleryImage" @text="addText" @image="addImage" />
              <div v-if="!diagram.nodes.length" class="canvas-hint"><CpuChipIcon class="ui-icon icon-empty" aria-hidden="true" /><p v-if="editable">{{ t('insertHint') }}</p>
                <button v-if="editable && paletteCollapsed" class="secondary" @click="togglePalette"><PlusIcon class="ui-icon" aria-hidden="true" />{{ t('showBlocks') }}</button>
              </div>
              <div v-if="editable && (groupedSelection || lockedSelection)" class="selection-actions">
                <button v-if="groupedSelection" class="secondary" :disabled="busy || yamlDirty || !!saveConflict || !!pendingDraft" @click="organizeSelection('ungroup')">{{ lang === 'es' ? 'Desagrupar' : 'Ungroup' }}</button>
                <button v-if="lockedSelection" class="secondary" :disabled="busy || yamlDirty || !!saveConflict || !!pendingDraft" @click="organizeSelection('unlock')">{{ lang === 'es' ? 'Desbloquear' : 'Unlock' }}</button>
              </div>
              <button v-if="smallScreen && (selectedNode || selectedEdge) && inspectorCollapsed" class="secondary board-selection" @click="panel='properties'; showInspector()">
                <WrenchScrewdriverIcon class="ui-icon" aria-hidden="true" /> {{ t('properties') }}
              </button>
            </div>
            <div v-if="!smallScreen" v-show="!inspectorCollapsed" class="panel-resizer" role="separator" tabindex="0" aria-orientation="vertical" aria-controls="editor-inspector"
              :aria-label="t('panelWidth')" :title="t('panelWidthHint')" :aria-valuenow="panelWidth" :aria-valuemin="panelWidthLimits.min" :aria-valuemax="panelWidthMax(viewportWidth)" :aria-valuetext="panelWidth + ' px'"
              @pointerdown="startPanelResize" @keydown="resizePanelWithKey" @dblclick="yamlPanelWidth = panelWidthLimits.default"></div>
            <aside v-show="!inspectorCollapsed" id="editor-inspector" class="inspector"><div class="tabs"><button :class="{active: panel==='ai'}" @click="openAi"><SparklesIcon class="ui-icon" aria-hidden="true" /> {{ t('ai') }}</button><button :class="{active: panel==='properties'}" @click="panel='properties'"><WrenchScrewdriverIcon class="ui-icon" aria-hidden="true" /> {{ t('properties') }}</button><button :class="{active: panel==='yaml'}" @click="panel='yaml'"><CodeBracketIcon class="ui-icon" aria-hidden="true" /> YAML</button><button :class="{active: panel==='history'}" @click="panel='history'; loadRevisions()"><ClockIcon class="ui-icon" aria-hidden="true" /> {{ t('history') }}</button><button :class="{active: panel==='settings'}" @click="openProjectSettings"><Cog6ToothIcon class="ui-icon" aria-hidden="true" /> {{ t('projectSettings') }}</button><button :class="{active: panel==='help'}" @click="panel='help'"><QuestionMarkCircleIcon class="ui-icon" aria-hidden="true" /> {{ t('help') }}</button></div>
              <AiPanel v-show="panel==='ai'" :key="user?.id + ':' + user?.role + ':' + project.id + ':' + editable" :project-id="project.id" :revision="project.revision" :snapshot="diagram" :yaml-dirty="yamlDirty" :editable="editable" :language="lang" @select="selectAiNode" />
              <div v-if="panel==='properties'" class="inspector-content">
                <AnnotationInspector v-if="selected?.annotation" :key="selected.id" :value="selected.annotation" :disabled="!canChangeVisibility"
                  :signature="textSignature(selected.annotation, textPeople, t('projectMember'))"
                  :language="lang" :t="t" @change="updateAnnotation(selected.id, $event)" @duplicate="duplicateNode" @remove="removeNode" />
                <template v-else-if="selected"><div class="eyebrow">{{ t('select') }}</div><h2>{{ selected.block.name }}</h2><HelpLinks :topics="['properties', 'selection']" :language="lang" /><SchematicDownload :url="selected.block.design_block_kicad" :language="lang" /><label>{{ t('name') }}<input :value="selected.block.name" :disabled="!editable" @input="updateNodeField('name',($event.target as HTMLInputElement).value)"></label><label>{{ t('function') }}<input :value="selected.block.function" :disabled="!editable" @input="updateNodeField('function',($event.target as HTMLInputElement).value)"></label><label>{{ t('model') }}<input :value="selected.block.model" :disabled="!editable" @input="updateNodeField('model',($event.target as HTMLInputElement).value)"></label>
                <div class="section-heading"><h3>{{ t('blockProperties') }}</h3></div>
                <p v-if="!selectedProperties.length" class="hint">{{ t('noBlockProperties') }}</p>
                <p v-else-if="editable" class="hint">{{ t('visiblePropertiesHint') }}</p>
                <label v-for="[key, value] in selectedProperties" :key="key" class="block-property-row">
                  <input v-if="editable" type="checkbox" :checked="selected.visibleProperties?.includes(key) ?? false"
                    :aria-label="t('showProperty').replace('{key}', key)" :disabled="!canChangeVisibility"
                    @change="toggleProperty(key, ($event.target as HTMLInputElement).checked)" />
                  <span>{{ key }}</span>
                  <strong>{{ formatProperty(value) }}</strong>
                </label>
                <div class="image-field mt-5 rounded-xl border border-[var(--border)] p-3"><div class="mb-2 text-xs font-bold">{{ t('image') }}</div><img v-if="safeImage(selected.block.image)" :src="safeImage(selected.block.image)" :alt="selected.block.name" class="mb-3 h-20 w-20 rounded-lg object-cover"><input :value="selected.block.image || ''" type="text" :placeholder="t('imageUrlPlaceholder')" :disabled="!editable" class="w-full" @change="updateNodeField('image',($event.target as HTMLInputElement).value)"><p class="hint">{{ t('copyFromGallery') }}</p></div><div class="block-extra-fields"><label>{{ t('blockHeaderColor') }}<div class="block-color-inputs"><input type="color" :value="safeHexColor(selected.block.color) || '#64748b'" :disabled="!editable" :aria-label="t('blockHeaderColor')" @change="setNodeColor(($event.target as HTMLInputElement).value)"><input type="text" :value="selected.block.color || ''" placeholder="#RRGGBB" :disabled="!editable" :aria-label="t('blockHeaderColorHex')" @change="setNodeColor(($event.target as HTMLInputElement).value)"><button v-if="editable && selected.block.color" class="secondary" @click="setNodeColor('')">{{ t('clearColor') }}</button></div></label><label>{{ t('notes') }}<textarea :value="typeof selected.block.properties?.notes === 'string' ? selected.block.properties.notes : ''" :disabled="!editable" rows="4" @change="setNodeNotes(($event.target as HTMLTextAreaElement).value)"></textarea></label></div><div class="section-heading"><h3>{{ t('links') }}</h3></div><div v-for="link in propertyLinks(selected.block.properties)" :key="link.index" class="property-link-row"><input :aria-label="t('linkName')" :value="link.label" :disabled="!editable" @change="applyNodeLink(link.index, ($event.target as HTMLInputElement).value, link.url)"><input :aria-label="t('linkUrl')" type="url" :value="link.url" :disabled="!editable" @change="applyNodeLink(link.index, link.label, ($event.target as HTMLInputElement).value)"><div class="property-link-actions"><a v-if="safeExternalUrl(link.url)" class="datasheet-link" :href="safeExternalUrl(link.url)" target="_blank" rel="noopener noreferrer"><LinkIcon class="ui-icon" aria-hidden="true" /> {{ t('openLink') }}</a><button v-if="editable" class="link-button" :aria-label="t('removeLink')" @click="applyNodeLink(link.index, link.label, link.url, true)">{{ t('removeLink') }}</button></div></div><div v-if="editable" class="property-link-add"><input v-model="nodeLinkLabel" :aria-label="t('linkName')" :placeholder="t('linkName')"><input v-model="nodeLinkUrl" :aria-label="t('linkUrl')" type="url" placeholder="https://..."><button class="secondary" @click="applyNodeLink(Number.MAX_SAFE_INTEGER, nodeLinkLabel, nodeLinkUrl)">{{ t('addLink') }}</button></div><div class="detail-line"><span>{{ t('version') }}</span><strong>{{ selected.libraryVersion || '—' }}</strong></div><HelpLink topic="versions" :language="lang" variant="text" /><button v-if="editable && outdatedVersion(selected.libraryId, selected.libraryVersion, latestVersions)" class="secondary wide" @click="updateNodeToLatest">{{ t('updateToLatest').replace('{version}', String(outdatedVersion(selected.libraryId, selected.libraryVersion, latestVersions))) }}</button><div class="section-heading"><h3>{{ t('ports') }}</h3><HelpLink topic="ports" :language="lang" /></div>
                <p v-if="editable" class="hint">{{ t('projectPortHint') }} {{ t('protocolHint') }}</p>
                <PortCompatibility v-for="(port, index) in selected.block.ports" :key="selected.id + ':' + port.id"
                  :port="port" :ports="selected.block.ports" :reading="voltages.port(selected.id, port.id)" :language="lang" :suggestions="projectProtocols"
                  :editable="editable && !busy && !yamlDirty && !pendingDraft && !saveConflict"
                  @change="setProjectPort(index, $event)">
                  <VoltageTrace v-if="port.protocol.trim() === 'POWER' || supportsLogic(port)" :graph="voltages" :node="selected.id"
                    :id="port.id" :logic="port.protocol.trim() !== 'POWER'" :language="lang" navigate @locate="locateVoltage" />
                </PortCompatibility>
                <button v-if="editable" class="secondary wide" :disabled="busy || yamlDirty" @click="duplicateNode">{{ t('duplicateNode') }}</button><button v-if="editable" class="danger wide" @click="removeNode">{{ t('removeNode') }}</button></template><template v-else-if="selectedEdge"><h2>{{ t('connections') }}</h2>
                  <HelpLinks :topics="['wiring', 'converters']" :language="lang" />
                  <VoltageReport :graph="voltages" :doc="diagram" :language="lang" :edge-id="selectedEdge" @locate="locateVoltage" /><p class="hint">{{ t('routeHint') }}</p><button v-if="editable" class="secondary wide" @click="resetEdgeRoute"><ArrowPathIcon class="ui-icon" aria-hidden="true" /> {{ t('resetRoute') }}</button><button v-if="editable" class="danger wide" @click="removeEdge">{{ t('removeEdge') }}</button></template><div v-else class="inspector-empty"><CubeIcon class="ui-icon icon-empty" aria-hidden="true" /><p>{{ t('select') }}</p><HelpLinks class="justify-center" :topics="['canvas', 'selection', 'wiring']" :language="lang" /></div></div>

              <div v-else-if="panel==='yaml'" class="inspector-content yaml-content"><p class="hint">{{ t('blockYaml') }}</p><HelpLinks :topics="['yaml', 'nodes', 'ports', 'edges']" :language="lang" /><DocumentLimitsHint kind="project" :language="lang" /><textarea v-model="yamlDraft" spellcheck="false" :readonly="!editable" @input="onYamlInput"></textarea><div v-if="yamlError" class="message error">{{ yamlError }}</div><button v-if="editable" class="secondary wide" :disabled="!yamlDirty" @click="applyYaml">{{ t('apply') }}</button></div>
              <div v-else-if="panel==='settings'" class="inspector-content project-settings-panel"><h2>{{ t('projectSettings') }}</h2><div class="detail-line"><span>{{ t('creator') }}</span><strong>{{ project.creator || t('sugarUser') }}</strong></div><div class="detail-line"><span>{{ t('createdAt') }}</span><strong>{{ new Date(project.created_at || '').toLocaleString(lang) }}</strong></div><SelectField v-model="projectSettings.visibility" class="sugar-ui" :label="t('visibility')" :disabled="!projectOwner || busy" :items="[{ value: 'private', label: t('private') }, { value: 'public', label: t('public') }]" /><p class="hint">{{ projectSettings.visibility === 'public' ? t('publicHint') : t('privateHint') }}</p><HelpLinks :topics="['visibility']" :language="lang" /><button v-if="projectOwner" class="primary wide" :disabled="busy" @click="saveProjectSettings">{{ t('saveSettings') }}</button><GithubProjectTarget v-if="project" :key="user.id + ':' + user.role + ':' + project.id + ':' + mfaSessionEpoch" :project="project" :user-id="user.id" :language="lang" @updated="githubTargetUpdated" @refresh="refreshProjectSync" /><div class="share-section"><h3>{{ t('share') }}</h3>
                <HelpLinks :topics="['sharing', 'viewer']" :language="lang" />
                <template v-if="shareContext && shareReady">
                  <label>{{ t('shareDuration') }}
                    <select v-model="shareLimited" :disabled="busy || projectSettingsDirty">
                      <option :value="false">{{ t('shareForever') }}</option>
                      <option :value="true">{{ t('shareUntil') }}</option>
                    </select>
                  </label>
                  <label v-if="shareLimited">{{ t('shareLocal') }} · {{ shareZone }}
                    <input v-model="shareDate" type="datetime-local" :disabled="busy || projectSettingsDirty" required>
                  </label>
                  <p class="hint">{{ t('shareExpiryHint') }}</p>
                </template>
                <button v-if="projectOwner || project.visibility==='public'" class="secondary wide" :disabled="shareBlocked" @click="shareProject()"><ShareIcon class="ui-icon" aria-hidden="true" /> {{ t('share') }}</button><button v-if="projectOwner || project.visibility==='public'" class="secondary wide" :disabled="shareBlocked" @click="shareProject(true)"><CodeBracketIcon class="ui-icon" aria-hidden="true" /> {{ t('embedHtml') }}</button><p v-if="projectSettingsDirty" class="hint">{{ t('saveBeforeSharing') }}</p><label v-if="shareUrl">{{ t('shareLink') }}<input :value="shareUrl" readonly @focus="($event.target as HTMLInputElement).select()"></label><div v-if="embedCode && !projectSettingsDirty" class="embed-code"><label>{{ t('embedHtml') }}<textarea :value="embedCode" readonly rows="7" spellcheck="false" @focus="($event.target as HTMLTextAreaElement).select()"></textarea></label><p class="hint">{{ t('embedHint') }}</p><p v-if="project.visibility==='private'" class="hint">{{ t('embedPrivateHint') }}</p></div><button v-if="projectOwner && project.visibility==='private'" class="link-button" :disabled="busy || !shareReady" @click="revokeShare">{{ t('revokeLink') }}</button></div><div class="sync-section"><div class="section-heading"><h3>{{ t('sync') }}</h3></div><p v-if="!project.sync_repository" class="hint">{{ t('syncNotConfigured') }}</p><div v-for="job in projectSyncJobs" :key="job.created_at + job.revision" class="version-row"><span>v{{ job.revision }} · {{ job.target_repository }}</span><small >{{ job.status }}{{ job.error ? ' · ' + githubMessage(job.error, lang) : '' }}</small></div></div><div class="settings-history"><ProjectMembers v-if="projectOwner && project" :key="user?.id + ':' + user?.role + ':' + project.id" :project-id="project.id" :language="lang" /><p v-if="!editable" class="hint">{{ t('readOnlyProject') }}</p><h3>{{ t('settingsHistory') }}</h3><div v-for="item in projectSettingsHistory" :key="item.id" class="history-item"><small>{{ item.author || t('sugarUser') }} · {{ new Date(item.created_at).toLocaleString(lang) }}</small><p>{{ item.before.visibility }} → {{ item.after.visibility }} · {{ item.before.sync_repository || '—' }} → {{ item.after.sync_repository || '—' }}</p></div><button v-if="settingsHistoryCursor" class="secondary wide" :disabled="busy || settingsHistoryLoading" @click="moreSettingsHistory">{{ t('loadMoreSettingsHistory') }}</button><p class="hint" role="status">{{ t('settingsHistoryLoaded').replace('{count}', String(projectSettingsHistory.length)) }}</p></div></div>
              <div v-else-if="panel==='history'" class="inspector-content"><h2>{{ t('history') }}</h2><HelpLinks :topics="editable ? ['revisions', 'restore'] : ['revisions']" :language="lang" /><p v-if="!revisions.length" class="hint">{{ t('emptyHistory') }}</p><div v-for="r in revisions" :key="r.revision" class="history-item"><div><strong>v{{ r.revision }}</strong><small>{{ new Date(r.created_at).toLocaleString(lang) }}</small></div><p>{{ r.summary }}</p><small>{{ r.author || t('sugarUser') }}</small><button v-if="editable && r.revision !== project.revision" class="link-button" @click="restoreRevision(r.revision!)">{{ t('restore') }}</button></div><button v-if="revisionsCursor" class="secondary wide" :disabled="busy || revisionsLoading" @click="moreRevisions">{{ t('loadMoreRevisions') }}</button><p class="hint" role="status">{{ t('revisionsLoaded').replace('{count}', String(revisions.length)) }}</p><div class="compare-box"><h3>{{ t('compare') }}</h3><select v-model.number="compareFrom"><option :value="null">—</option><option v-for="r in revisions" :key="r.revision" :value="r.revision">v{{ r.revision }}</option></select><select v-model.number="compareTo"><option :value="null">—</option><option v-for="r in revisions" :key="r.revision" :value="r.revision">v{{ r.revision }}</option></select><button class="secondary wide" @click="compareRevisions">{{ t('compare') }}</button><DocumentLimitsHint kind="comparison" :language="lang" /><pre v-if="diffText" class="diff">{{ diffText }}</pre></div></div><EditorHelp @shortcuts="showShortcuts" v-if="panel==='help'" :language="lang" @privacy="openPrivacy" />
            </aside></div>
        </template>
        <LibraryPage
          v-else-if="page === 'library'"
          :language="lang"
          :editable="editable"
          :selected="blockSelection?.id"
          :creating="showNewBlock"
          :wide="libraryWide"
          @create="newBlock"
        >
          <template #categories>
            <section class="content-card">
              <h2>{{ t('manageCategories') }}</h2>
              <HelpLinks :topics="admin ? ['blocks', 'shared-catalog'] : ['blocks']" :language="lang" />
              <div class="category-admin-content">
                <p class="hint">{{ t('libraryScopeHint') }}</p>
                <label v-if="admin">
                  {{ t('libraryScope') }}
                  <select v-model="newCategoryScope">
                    <option value="personal">{{ t('libraryPersonal') }}</option>
                    <option value="catalog">{{ t('libraryCatalog') }}</option>
                  </select>
                </label>
                <CategoryPagesControl
                  :cursor="categoriesCursor"
                  :loading="busy || categoriesLoading"
                  :count="categories.length"
                  :language="lang"
                  @more="moreCategories"
                />
                <div class="category-create">
                  <input v-model="newCategoryName" :aria-label="t('categoryName')" :placeholder="t('categoryName')" />
                  <select v-model="newCategoryParent" :aria-label="t('parentCategory')">
                    <option value="">{{ t('mainCategory') }}</option>
                    <option v-for="root in categoryCreationRoots" :key="root.id" :value="root.id">
                      {{ root.name }} · {{ root.owner_id ? t('libraryPersonal') : t('libraryCatalog') }}
                    </option>
                  </select>
                  <IconPicker
                    v-model="newCategoryIcon"
                    :language="lang"
                    :inheritable="!!newCategoryParent"
                    :inherited-icon="categories.find((c) => c.id === newCategoryParent)?.icon"
                  />
                  <button
                    class="primary"
                    :disabled="busy || !newCategoryName.trim() || (!newCategoryParent && !newCategoryIcon)"
                    @click="createCatalogCategory"
                  >
                    {{ t('create') }}
                  </button>
                </div>
                <div
                  v-for="category in activeCategories.filter((c) => c.permissions?.canEdit)"
                  :key="category.id"
                  class="category-admin-row"
                >
                  <CategorySymbol
                    :icon="categoryIconEdits[category.id] || categories.find((c) => c.id === category.parent_id)?.icon"
                  />
                  <input v-model="categoryEdits[category.id]" :aria-label="t('categoryName')" />
                  <small>{{ category.slug }}</small>
                  <IconPicker
                    v-model="categoryIconEdits[category.id]"
                    :language="lang"
                    :inheritable="!!category.parent_id"
                    :inherited-icon="categories.find((c) => c.id === category.parent_id)?.icon"
                  />
                  <button
                    class="secondary"
                    :disabled="
                      busy ||
                      (categoryEdits[category.id] === category.name && categoryIconEdits[category.id] === category.icon)
                    "
                    @click="renameCatalogCategory(category)"
                  >
                    {{ t('saveSettings') }}
                  </button>
                  <button class="text-danger" :disabled="busy" @click="deleteCatalogCategory(category)">
                    {{ t('delete') }}
                  </button>
                </div>
              </div>
            </section>
          </template>
          <template #catalog="{ close }">
            <BlockCatalogStatus
              :count="blocks.length"
              :status="catalogStatus"
              :failure="catalogFailure"
              :language="lang"
              @retry="blockCatalog.load"
              @refresh="blockCatalog.refresh"
            />
            <BlockCatalog
              :items="blocks"
              :complete="catalogStatus === 'complete'"
              :categories="categories"
              mode="library"
              :selected-id="blockSelection?.id"
              :editable="editable"
              :language="lang"
              @select="id => { close(); if (blockSelection?.id !== id) selectBlock(id) }"
            />
            <CategoryPagesControl
              :cursor="categoriesCursor"
              :loading="busy || categoriesLoading"
              :count="categories.length"
              :language="lang"
              @more="moreCategories"
            />
          </template>
          <template #title>
            <div class="detail-title">
              <h2>{{ blockSelection?.name || t('newBlock') }}</h2>
              <p v-if="blockSelection" class="hint">
                {{ blockSelection.permissions?.scope === 'personal' ? t('libraryPersonal') : t('libraryCatalog') }}
              </p>
              <button v-if="blockSelection && editable" class="secondary" @click="copyLibraryBlock">
                {{ t('copyToPersonal') }}
              </button>
              <label v-if="showNewBlock && admin">
                {{ t('libraryScope') }}
                <select v-model="newBlockScope">
                  <option value="personal">{{ t('libraryPersonal') }}</option>
                  <option value="catalog">{{ t('libraryCatalog') }}</option>
                </select>
              </label>
              <span v-if="blockSelection" class="revision-pill">v{{ blockSelection.latest_version }}</span>
            </div>
          </template>
          <template #overview>
            <section class="content-card">
              <h2>{{ t('blockDetails') }}</h2>
              <div class="library-fields">
                <label v-for="field in blockFields" :key="field">
                  {{ t(field) }}
                  <input
                    :value="draftBlock?.[field] || ''"
                    :disabled="!libraryEditable || !draftBlock"
                    @change="editBlockField(field, ($event.target as HTMLInputElement).value)"
                  />
                </label>
              </div>
              <div class="block-classification">
                <label>
                  {{ t('category') }}
                  <select
                    :value="blockDraftCategory()"
                    :disabled="!libraryEditable"
                    @change="applyBlockCategory(($event.target as HTMLSelectElement).value)"
                  >
                    <option value="">{{ t('selectCategory') }}</option>
                    <option v-for="root in blockCategoryRoots" :key="root.id" :value="root.slug">
                      {{ root.name }} · {{ root.owner_id ? t('libraryPersonal') : t('libraryCatalog') }}
                    </option>
                  </select>
                </label>
                <label>
                  {{ t('subcategory') }}
                  <select
                    :value="blockDraftSubcategory()"
                    :disabled="!libraryEditable || !blockDraftCategory()"
                    @change="applyBlockCategory(blockDraftCategory(), ($event.target as HTMLSelectElement).value)"
                  >
                    <option value="">{{ t('noSubcategory') }}</option>
                    <option v-for="child in childCategories(blockDraftCategory())" :key="child.id" :value="child.slug">
                      {{ child.name }}
                    </option>
                  </select>
                </label>
              </div>
              <CategoryPagesControl
                :cursor="categoriesCursor"
                :loading="busy || categoriesLoading"
                :count="categories.length"
                :language="lang"
                @more="moreCategories"
              />
              <p v-if="!rootCategories.some((category) => category.slug === blockDraftCategory())" class="hint">
                {{ t('categoryRequired') }}
              </p>
              <div class="block-extra-fields">
                <label>
                  {{ t('blockHeaderColor') }}
                  <div class="block-color-inputs">
                    <input
                      type="color"
                      :value="libraryColor(blockDraft) || '#64748b'"
                      :disabled="!libraryEditable"
                      :aria-label="t('blockHeaderColor')"
                      @change="setBlockColor(($event.target as HTMLInputElement).value)"
                    />
                    <input
                      type="text"
                      :value="libraryColor(blockDraft) || ''"
                      placeholder="#RRGGBB"
                      :disabled="!libraryEditable"
                      :aria-label="t('blockHeaderColorHex')"
                      @change="setBlockColor(($event.target as HTMLInputElement).value)"
                    />
                    <button v-if="libraryEditable && libraryColor(blockDraft)" class="secondary" @click="setBlockColor('')">
                      {{ t('clearColor') }}
                    </button>
                  </div>
                </label>
                <label>
                  {{ t('notes') }}
                  <textarea
                    :value="typeof libraryProperties(blockDraft).notes === 'string' ? libraryProperties(blockDraft).notes as string : ''"
                    :disabled="!libraryEditable"
                    rows="4"
                    @change="setBlockNotes(($event.target as HTMLTextAreaElement).value)"
                  ></textarea>
                </label>
              </div>
            </section>
            <section class="content-card">
              <h2>{{ t('ports') }}</h2>
              <HelpLinks :topics="['ports', 'power', 'logic']" :language="lang" />
              <p v-if="!draftPorts.length" class="hint">{{ t('invalidPorts') }}</p>
              <p v-else-if="libraryEditable" class="hint">{{ t('protocolHint') }}</p>
              <PortCompatibility v-for="(port, index) in draftPorts" :key="(blockSelection?.id || 'new') + ':' + index + ':' + port.id"
                :port="port" :ports="draftPorts" :language="lang" :suggestions="libraryProtocols" :editable="libraryEditable && !busy"
                @change="setLibraryPort(index, $event)" />
            </section>
          </template>
          <template #files>
            <div class="library-pair">
              <section class="content-card" v-if="libraryEditable || blockSchematic">
                <h2>{{ t('schematic') }}</h2>
                <HelpLinks :topics="['kicad']" :language="lang" />
                <SchematicDownload :url="blockSchematic" :language="lang" />
                <template v-if="libraryEditable">
                  <label>
                    {{ t('schematic') }}
                    <input type="file" accept=".kicad_sch" :disabled="busy" @change="selectSchematic" />
                  </label>
                  <p class="hint">{{ t('schematicLimit') }}</p>
                  <p v-if="pendingSchematic" class="hint" role="status">
                    {{ t('schematicPending') }} · {{ pendingSchematic.name }}
                    <button type="button" class="link-button" :disabled="busy" @click="pendingSchematic = undefined">
                      {{ t('cancel') }}
                    </button>
                  </p>
                  <button v-if="blockSchematic" type="button" class="secondary" :disabled="busy" @click="removeSchematic">
                    {{ t('removeSchematic') }}
                  </button>
                </template>
              </section>
              <section class="content-card">
                <h2>{{ t('image') }}</h2>
                <HelpLinks :topics="['gallery']" :language="lang" />
                <img
                  v-if="imageFromYaml(blockDraft)"
                  :src="imageFromYaml(blockDraft)"
                  :alt="blockSelection?.name || t('newBlock')"
                  class="mb-3 h-24 w-24 rounded-lg object-cover"
                />
                <label>
                  {{ t('imageUrl') }}
                  <input
                    :value="imageFromYaml(blockDraft)"
                    type="text"
                    :placeholder="t('imageUrlPlaceholder')"
                    :disabled="!libraryEditable"
                    @change="setBlockImage(($event.target as HTMLInputElement).value)"
                  />
                </label>
                <p class="hint">{{ t('copyFromGallery') }}</p>
              </section>
            </div>
            <section class="content-card">
              <h2>{{ t('links') }}</h2>
              <div v-for="link in propertyLinks(libraryProperties(blockDraft))" :key="link.index" class="property-link-row">
                <input
                  :aria-label="t('linkName')"
                  :value="link.label"
                  :disabled="!libraryEditable"
                  @change="applyBlockLink(link.index, ($event.target as HTMLInputElement).value, link.url)"
                />
                <input
                  :aria-label="t('linkUrl')"
                  type="url"
                  :value="link.url"
                  :disabled="!libraryEditable"
                  @change="applyBlockLink(link.index, link.label, ($event.target as HTMLInputElement).value)"
                />
                <div class="property-link-actions">
                  <a
                    v-if="safeExternalUrl(link.url)"
                    class="datasheet-link"
                    :href="safeExternalUrl(link.url)"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <LinkIcon class="ui-icon" aria-hidden="true" />
                    {{ t('openLink') }}
                  </a>
                  <button
                    v-if="libraryEditable"
                    class="link-button"
                    :aria-label="t('removeLink')"
                    @click="applyBlockLink(link.index, link.label, link.url, true)"
                  >
                    {{ t('removeLink') }}
                  </button>
                </div>
              </div>
              <div v-if="libraryEditable" class="property-link-add">
                <input v-model="libraryLinkLabel" :aria-label="t('linkName')" :placeholder="t('linkName')" />
                <input v-model="libraryLinkUrl" :aria-label="t('linkUrl')" type="url" placeholder="https://..." />
                <button
                  class="secondary"
                  @click="applyBlockLink(Number.MAX_SAFE_INTEGER, libraryLinkLabel, libraryLinkUrl)"
                >
                  {{ t('addLink') }}
                </button>
              </div>
              <p v-else-if="!propertyLinks(libraryProperties(blockDraft)).length" class="hint">
                {{ t('collectionEmpty') }}
              </p>
            </section>
          </template>
          <template #yaml>
            <section class="content-card">
              <div class="yaml-editor-heading">
                <h2>{{ t('blockYaml') }}</h2>
                <button class="secondary" :aria-pressed="libraryWide" @click="libraryWide = !libraryWide">
                  {{ libraryWide ? t('normalWidth') : t('wideEditor') }}
                </button>
              </div>
              <HelpLinks :topics="['yaml', 'ports']" :language="lang" />
              <DocumentLimitsHint kind="block" :language="lang" />
              <textarea
                v-model="blockDraft"
                class="block-editor"
                :aria-label="t('blockYaml')"
                spellcheck="false"
                :readonly="!libraryEditable"
              ></textarea>
            </section>
          </template>
          <template #history="{ preview }">
            <template v-if="blockSelection">
              <div v-if="pendingBlockRestore !== null" class="restore-category">
                <p class="hint">{{ t('restoreCategoryHint') }}</p>
                <select v-model="restoreCategory" :aria-label="t('category')" @change="restoreSubcategory = ''">
                  <option value="">{{ t('selectCategory') }}</option>
                  <option v-for="root in blockCategoryRoots" :key="root.id" :value="root.slug">
                    {{ root.name }} · {{ root.owner_id ? t('libraryPersonal') : t('libraryCatalog') }}
                  </option>
                </select>
                <select v-model="restoreSubcategory" :aria-label="t('subcategory')" :disabled="!restoreCategory">
                  <option value="">{{ t('noSubcategory') }}</option>
                  <option v-for="child in childCategories(restoreCategory)" :key="child.id" :value="child.slug">
                    {{ child.name }}
                  </option>
                </select>
                <button class="secondary" :disabled="!restoreCategory || busy" @click="confirmBlockRestore">
                  {{ t('restore') }}
                </button>
                <button class="link-button" @click="pendingBlockRestore = null">{{ t('cancel') }}</button>
              </div>
              <section class="content-card">
                <h2>{{ t('blockVersions') }}</h2>
                <HelpLinks :topics="['versions']" :language="lang" />
                <div v-for="v in blockVersions" :key="v.version" class="version-row">
                  <span>v{{ v.version }} · {{ v.summary }}</span>
                  <small>{{ v.author || t('sugarUser') }}</small>
                  <button class="link-button" @click="viewBlockVersion(v.version!, preview)">{{ t('view') }}</button>
                  <button
                    v-if="libraryEditable && v.version !== blockSelection.latest_version"
                    class="link-button"
                    @click="restoreBlockVersion(v.version!)"
                  >
                    {{ t('restore') }}
                  </button>
                </div>
                <div class="pagination-controls">
                  <button
                    v-if="blockVersionsCursor"
                    class="secondary"
                    :disabled="busy || blockVersionsLoading"
                    @click="moreBlockVersions"
                  >
                    {{ t('loadMoreVersions') }}
                  </button>
                  <p class="hint" role="status">
                    {{ t('versionsLoaded').replace('{count}', String(blockVersions.length)) }}
                  </p>
                </div>
              </section>
              <div class="content-card compare-box">
                <h2>{{ t('compare') }}</h2>
                <select :aria-label="t('compareStart')" v-model.number="blockCompareFrom">
                  <option :value="null">—</option>
                  <option v-for="v in blockVersions" :key="v.version" :value="v.version">v{{ v.version }}</option>
                </select>
                <select :aria-label="t('compareEnd')" v-model.number="blockCompareTo">
                  <option :value="null">—</option>
                  <option v-for="v in blockVersions" :key="v.version" :value="v.version">v{{ v.version }}</option>
                </select>
                <button class="secondary" @click="compareBlockVersions">{{ t('compare') }}</button>
                <DocumentLimitsHint kind="comparison" :language="lang" />
                <pre v-if="blockDiffText" class="diff">{{ blockDiffText }}</pre>
              </div>
            </template>
          </template>
          <template #save>
            <div v-if="errorMessage" class="message error inline-error" role="alert">{{ errorMessage }}</div>
            <div class="content-card inline-form" v-if="libraryEditable">
              <input v-model="blockSummary" :aria-label="t('summary')" :placeholder="t('summary')" />
              <button class="primary" :disabled="busy" @click="saveBlock">{{ t('save') }}</button>
              <button v-if="blockSelection && libraryEditable" class="danger" @click="deleteBlock">
                {{ t('moveToTrash') }}
              </button>
            </div>
          </template>
        </LibraryPage>
        <GalleryPage v-else-if="page === 'gallery'" :key="user.id + ':' + user.role" :user="user"
          :images="galleryImages" :loading="galleryLoading" :busy="busy" :has-more="!!galleryCursor"
          :storage-version="galleryStorageVersion" :mode="imageView" :filters="imageFilters"
          @mode="imageView = $event" @apply="applyCollectionFilters('images', $event)"
          @sort="sortCollectionBy('images', $event)" @more="moreGallery"
          @upload="uploadGalleryImage" @remove="deleteGalleryImage" />
        <UserManagement v-else-if="page==='users' && admin" :actor="user" :users="users"
          :busy="busy || usersLoading" :more="!!usersCursor" @reload="manageUsers()" @more="moreUsers"
          @create="createUser" @role-change="setRole" @change="changeAccess" />
        <TrashPanel v-else-if="page==='trash'" :key="'trash:' + user.id + user.role" :language="lang" :admin="admin" @changed="kind => { if (kind === 'block') void blockCatalog.refresh(); loadBasics(); galleryStorageVersion++ }" />
        <SettingsPage v-else-if="page==='settings'" :key="user.id + ':' + user.role"
          :user="user" :busy="busy" :callback="githubCallback" :link-return="linkReturn" @link-consumed="linkReturn=null" :session-epoch="mfaSessionEpoch"
          @saved="saveProfileName" @profile-changed="refreshProfile" @closed="accountClosed" @privacy="openPrivacy"
          @mfa="mfaSessionEpoch++" @consumed="githubCallback=null" @preference="updatePreference"
          @password="changeOwnPassword" />
      </main>
      </div>
    </template>
  </div>
</template>
