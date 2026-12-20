<script setup lang="ts">
import AiChatLogo from '@api-starter-kit/ai-chat/components/AiChatLogo.vue'
import { hasPermission } from '@api-starter-kit/api-client/permission'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { useSettingsStore } from '@api-starter-kit/api-client/stores/settings'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@api-starter-kit/ui/sidebar'
import type { Component } from 'vue'
import type { RouteRecordNormalized } from 'vue-router'

import NavMain from '@/components/NavMain.vue'
import NavUser from '@/components/NavUser.vue'

withDefaults(
  defineProps<{
    variant?: 'sidebar' | 'floating' | 'inset'
  }>(),
  {
    variant: 'inset',
  }
)

const auth = useAuthStore()
const router = useRouter()
const settingsStore = useSettingsStore()
const { t } = useI18n()

interface NavMeta {
  group: string
  groupOrder?: number
  icon?: Component
  order?: number
}

interface NavGroup {
  title: string
  order: number
  items: Array<{
    title: string
    url: string
    icon?: Component
    order: number
  }>
}

const sidebarUser = computed(() => {
  const name = auth.user?.fullName || auth.user?.email || 'User'

  return {
    name,
    email: auth.user?.email || '',
    avatar: '',
  }
})

function getRouteNav(route: RouteRecordNormalized) {
  return route.meta.nav as NavMeta | undefined
}

const navGroups = computed(() => {
  const groups = new Map<string, NavGroup>()

  for (const route of router.getRoutes()) {
    const nav = getRouteNav(route)
    const title = route.meta.title as string | undefined
    const permission = route.meta.permission as string | string[] | undefined

    if (!nav || !title || !hasPermission(auth.user?.permissions, permission)) {
      continue
    }

    const group = groups.get(nav.group) ?? {
      title: t(nav.group),
      order: nav.groupOrder ?? nav.order ?? 0,
      items: [],
    }

    group.order = nav.groupOrder ?? group.order
    group.items.push({
      title: t(title),
      url: route.path,
      icon: nav.icon,
      order: nav.order ?? 0,
    })
    groups.set(nav.group, group)
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      items: group.items.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)),
    }))
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
})

async function handleLogout() {
  await auth.logout()
  await router.push({ name: 'login' })
}
</script>

<template>
  <Sidebar collapsible="offcanvas" :variant="variant">
    <SidebarHeader>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" as-child>
            <RouterLink to="/dashboard">
              <div
                class="flex aspect-square size-8 items-center justify-center rounded-lg bg-background shadow-xs"
              >
                <AiChatLogo />
              </div>
              <div class="grid flex-1 text-left text-sm/tight">
                <span class="truncate font-medium">{{ settingsStore.platformName }}</span>
                <span class="truncate text-xs text-muted-foreground">
                  {{ settingsStore.platformTagline }}
                </span>
              </div>
            </RouterLink>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarHeader>
    <SidebarContent>
      <NavMain
        v-for="group in navGroups"
        :key="group.title"
        :title="group.title"
        :items="group.items"
      />
    </SidebarContent>
    <SidebarFooter>
      <NavUser :user="sidebarUser" @logout="handleLogout" />
    </SidebarFooter>
  </Sidebar>
</template>
