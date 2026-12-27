<script setup lang="ts">
import { computed, ref } from 'vue'
import UCollapsible from '@nuxt/ui/components/Collapsible.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import UInput from '@nuxt/ui/components/Input.vue'
import USelect from '@nuxt/ui/components/Select.vue'
import UBadge from '@nuxt/ui/components/Badge.vue'
import UModal from '@nuxt/ui/components/Modal.vue'
import { ArrowPathIcon, UserPlusIcon, ChevronDownIcon } from '@heroicons/vue/24/outline'
import type { Role, User } from './types'
import { messages } from './i18n'
import HelpLinks from './HelpLinks.vue'
import { accountAction, type AccountAction } from './userAccess'

const props = defineProps<{
  actor: User
  users: User[]
  busy: boolean
  more: boolean
}>()
const expanded = ref(false)
const email = ref('')
const password = ref('')
const role = ref<Role>('dev')
function resetForm() {
  expanded.value = false
  email.value = ''
  password.value = ''
  role.value = 'dev'
}
const emit = defineEmits<{
  create: [data: { email: string; password: string; role: Role }, onCreated: () => void]
  reload: []
  more: []
  roleChange: [id: string, role: Role]
  change: [id: string, action: AccountAction]
}>()
const roles: Role[] = ['view', 'dev', 'Admin']
const t = (key: keyof typeof messages.es) => messages[props.actor.language][key]
const rows = computed(() => props.users.map(member => ({
  member,
  action: accountAction(member, props.actor.id),
  status: member.closed_at
    ? t('accountClosedOn').replace('{date}', new Date(member.closed_at).toLocaleDateString(props.actor.language))
    : t(member.active ? 'userActive' : 'inactive'),
})))
const pending = ref<{ member: User; action: AccountAction }>()
const prompts = { deleteUser: 'deactivateConfirm', reactivateUser: 'reactivateConfirm', reopenAccount: 'reopenConfirm' } as const
function confirmChange() {
  const request = pending.value
  pending.value = undefined
  if (request && !props.busy && accountAction(request.member, props.actor.id) === request.action) {
    emit('change', request.member.id, request.action)
  }
}
</script>

<template>
  <section class="sugar-ui mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-7 lg:p-10" :aria-busy="busy">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="eyebrow">{{ t('teamAccess') }}</div>
        <h1 class="font-display text-3xl font-bold tracking-tight">{{ t('users') }}</h1>
        <HelpLinks :topics="['roles']" :language="actor.language" />
      </div>
      <UButton variant="outline" color="neutral" class="min-h-11" :disabled="busy" @click="emit('reload')">
        <ArrowPathIcon class="size-5" aria-hidden="true" />{{ t('reloadUsers') }}
      </UButton>
    </header>
    <UCollapsible v-model:open="expanded" @update:open="open => { if (!open) resetForm() }">
      <template #default="{ open }">
        <UButton class="min-h-11 w-full justify-between sm:w-auto" size="xl" :disabled="busy">
          <UserPlusIcon class="size-5" aria-hidden="true" />{{ t('createUser') }}
          <ChevronDownIcon class="size-4" :class="{ 'rotate-180': open }" aria-hidden="true" />
        </UButton>
      </template>
      <template #content>
        <form class="mt-3 rounded-xl border border-default bg-default p-4 sm:p-5"
          @submit.prevent="emit('create', { email: email.trim(), password, role }, resetForm)">
          <div class="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem_auto]">
            <div class="min-w-0">
              <label for="new-user-email" class="mb-1.5 block text-sm font-medium">{{ t('email') }}</label>
              <UInput id="new-user-email" v-model="email" class="w-full" size="xl" :ui="{ base: 'min-h-11 text-base' }"
                type="email" autocomplete="off" required maxlength="254" :disabled="busy" />
            </div>
            <div class="min-w-0">
              <label for="new-user-password" class="mb-1.5 block text-sm font-medium">{{ t('password') }} (12+)</label>
              <UInput id="new-user-password" v-model="password" class="w-full" size="xl" :ui="{ base: 'min-h-11 text-base' }"
                type="password" autocomplete="new-password" required minlength="12" :disabled="busy" />
            </div>
            <div>
              <label for="new-user-role" class="mb-1.5 block text-sm font-medium">{{ t('role') }}</label>
              <USelect id="new-user-role" v-model="role" :items="roles" :portal="false" :disabled="busy"
                class="min-h-11 w-full" :ui="{ item: 'min-h-11' }" size="xl" />
            </div>
            <UButton type="submit" class="min-h-11 justify-center" size="xl" :disabled="busy">
              {{ t('create') }}
            </UButton>
          </div>
        </form>
      </template>
    </UCollapsible>
    <p class="text-sm text-muted" role="status">{{ users.length === 1 ? t('oneUserLoaded') : t('usersLoaded').replace('{count}', String(users.length)) }}</p>
    <ul class="divide-y divide-default rounded-xl border border-default bg-default">
      <li v-for="{ member, status, action } in rows" :key="member.id"
        class="grid grid-cols-[auto_1fr] items-center gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_7rem_11rem] sm:p-5">
        <div class="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
          <span class="avatar shrink-0 text-sm" aria-hidden="true">{{ member.email[0].toUpperCase() }}</span>
          <div class="min-w-0">
            <strong class="block text-sm font-semibold wrap-anywhere">{{ member.email }}</strong>
            <UBadge class="mt-1" variant="subtle" :color="member.closed_at ? 'warning' : member.active ? 'success' : 'neutral'">{{ status }}</UBadge>
          </div>
        </div>
        <div class="min-w-0">
          <USelect :model-value="member.role" :items="roles" :aria-label="t('role') + ' · ' + member.email"
            :disabled="busy || member.id === actor.id || !member.active" :portal="false"
            class="min-h-11 w-24 sm:w-full" :ui="{ item: 'min-h-11' }"
            @update:model-value="emit('roleChange', member.id, $event)" />
        </div>
        <UButton v-if="action" class="min-h-11 justify-center whitespace-normal" variant="soft"
          :color="action === 'deleteUser' ? 'error' : 'primary'" :disabled="busy"
          :aria-label="t(action) + ' · ' + member.email" @click="pending = { member, action }">{{ t(action) }}</UButton>
      </li>
    </ul>
    <UButton v-if="more" block variant="outline" class="min-h-11" :disabled="busy" @click="emit('more')">{{ t('loadMoreUsers') }}</UButton>
    <UModal :open="!!pending" :portal="false" :close="false" :title="pending && t(pending.action)"
      :description="pending && t(prompts[pending.action]).replace('{email}', pending.member.email)"
      :ui="{ description: 'wrap-anywhere', footer: 'justify-end flex-wrap' }"
      @update:open="open => { if (!open) pending = undefined }">
      <template #footer>
        <UButton class="min-h-11" color="neutral" variant="outline" @click="pending = undefined">{{ t('cancel') }}</UButton>
        <UButton v-if="pending" class="min-h-11" :color="pending.action === 'deleteUser' ? 'error' : 'primary'"
          :disabled="busy" @click="confirmChange">{{ t(pending.action) }}</UButton>
      </template>
    </UModal>
  </section>
</template>
