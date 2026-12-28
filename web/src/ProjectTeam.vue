<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import AuthorAvatar from './AuthorAvatar.vue'
import { sessionRequest } from './sessionRequest'
import { applyStatus, memberDetails, memberName, teamLabels, teamPollMs, teamSlots, teamStaleMs, type TeamMember } from './team'

// Mount with a key per project and account: a new instance never shows the previous team.
const props = defineProps<{ projectId: string; me: string; language: 'es' | 'en'; limit: number }>()
const text = computed(() => teamLabels[props.language])
const members = ref<TeamMember[]>([]), more = ref(false), tip = ref('')
const slots = computed(() => teamSlots(members.value, props.limit))
const list = ref<HTMLDialogElement>()
const controller = new AbortController()
let version = 0, updated = 0, timer = 0

async function request(path: string) {
  const response = await sessionRequest(`/api/projects/${props.projectId}/team${path}`, { signal: controller.signal })
  if (!response.ok) throw Object.assign(Error('Team unavailable'), { status: response.status })
  return response.json()
}
async function refresh(full = false) {
  const current = ++version
  try {
    let next: TeamMember[] | null = null
    if (!full && members.value.length) next = applyStatus(members.value, (await request('/status')).items)
    if (!next) {
      const team = await request('')
      if (current !== version) return
      next = team.items as TeamMember[]
      more.value = team.more
    }
    if (current !== version) return
    members.value = next
    updated = Date.now()
  } catch (error) {
    if (controller.signal.aborted || current !== version) return
    const status = (error as { status?: number }).status
    // Access was removed, or this reader isn't part of the team.
    if (status === 403 || status === 404) { list.value?.close(); members.value = [] }
    else if (Date.now() - updated >= teamStaleMs) members.value = members.value.map(member => ({ ...member, online: false }))
  }
}
const reload = () => { void refresh(true) }
const poll = () => { if (!document.hidden) void refresh() }
onMounted(() => {
  reload()
  timer = window.setInterval(poll, teamPollMs)
  document.addEventListener('visibilitychange', poll)
  window.addEventListener('sugar:team', reload)
})
onUnmounted(() => {
  controller.abort()
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', poll)
  window.removeEventListener('sugar:team', reload)
})
</script>

<template>
  <div v-if="members.length" class="project-team" role="group" :aria-label="text.title">
    <button v-for="member in slots.shown" :key="member.id" type="button" class="team-member" :class="{ offline: !member.online }"
      :aria-label="memberName(member, me, language) + ' · ' + memberDetails(member, language)"
      @mouseenter="tip = member.id" @mouseleave="tip = ''" @focus="tip = member.id" @blur="tip = ''" @click="tip = member.id" @keydown.esc="tip = ''">
      <AuthorAvatar :name="member.name" :image="member.avatar" />
      <i v-if="member.online" aria-hidden="true"></i>
      <span v-if="tip === member.id" class="team-tip" aria-hidden="true"><strong>{{ memberName(member, me, language) }}</strong>{{ memberDetails(member, language) }}</span>
    </button>
    <button v-if="slots.rest" type="button" class="team-rest" aria-haspopup="dialog" :aria-label="text.rest.replace('{count}', String(slots.rest))" @click="list?.showModal()">+{{ slots.rest }}</button>
    <dialog ref="list" class="team-list" aria-labelledby="team-title" @click.self="list?.close()">
      <header><h2 id="team-title">{{ text.title }}</h2><button type="button" :aria-label="text.close" @click="list?.close()"><XMarkIcon class="ui-icon" aria-hidden="true" /></button></header>
      <ul>
        <li v-for="member in slots.sorted" :key="member.id" :class="{ offline: !member.online }">
          <span class="team-face"><AuthorAvatar :name="member.name" :image="member.avatar" /><i v-if="member.online" aria-hidden="true"></i></span>
          <div><strong>{{ memberName(member, me, language) }}</strong><small>{{ memberDetails(member, language) }}</small></div>
        </li>
      </ul>
      <p v-if="more" class="hint">{{ text.more.replace('{count}', String(members.length)) }}</p>
    </dialog>
  </div>
</template>

<style scoped>
.project-team { --avatar-size: 30px; display: flex; flex: none; align-items: center; }
.header-team { margin-left: 8px; }
/* Small screens: float below the text and image tools, so neither the header nor the board changes size. */
.board-team { position: absolute; z-index: 4; top: 62px; left: 12px; padding-inline: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; }
.team-member, .team-rest { position: relative; display: grid; place-items: center; width: 36px; height: 44px; padding: 0; background: none; border: 0; border-radius: 10px; color: var(--text); cursor: pointer; }
.team-rest { width: auto; min-width: 44px; font-size: 13px; font-weight: 600; }
.team-rest:hover { background: var(--surface2); }
/* Only the photo fades: names and states keep their contrast. */
.offline :deep(.author-avatar) { opacity: .45; filter: grayscale(1); }
i { position: absolute; width: 11px; height: 11px; border: 2px solid var(--surface); border-radius: 50%; background: #1c9a5b; }
.team-member i { right: 2px; bottom: 6px; }
.team-tip { position: absolute; z-index: 12; top: calc(100% + 4px); left: 0; display: grid; gap: 2px; width: max-content; max-width: min(240px, 70vw); padding: 8px 12px; text-align: left; font-size: 13px; line-height: 1.35; overflow-wrap: anywhere; pointer-events: none; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 10px; box-shadow: 0 8px 24px #0002; }
.team-list { --avatar-size: 36px; margin: auto; padding: 0 20px 20px; width: min(420px, calc(100vw - 32px)); max-height: 80dvh; overflow: auto; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 16px; }
.team-list::backdrop { background: #0007; }
.team-list header { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; justify-content: space-between; padding: 12px 0; background: var(--surface); }
.team-list h2 { font: bold 20px 'Inter', Arial, sans-serif; }
.team-list header button { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 10px; }
.team-list ul { margin: 0; padding: 0; list-style: none; }
.team-list li { display: flex; align-items: center; gap: 12px; min-height: 56px; border-top: 1px solid var(--border); }
.team-list li div { display: grid; min-width: 0; overflow-wrap: anywhere; }
.team-list small { font-size: 13px; color: var(--muted); }
.team-face { position: relative; display: grid; flex: none; }
.team-face i { right: -2px; bottom: -2px; }
</style>
