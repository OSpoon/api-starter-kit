<script setup lang="ts">
import PageShell from '@api-starter-kit/ui/common/PageShell.vue'

const props = withDefaults(
  defineProps<{
    title: string
    description?: string
    navigationWidth?: string
  }>(),
  { navigationWidth: '12rem' }
)

const slots = useSlots()
</script>

<template>
  <PageShell
    :title="title"
    :description="description"
    :header-class="slots.navigation ? undefined : 'mx-auto w-full max-w-3xl'"
  >
    <template #actions><slot name="actions" /></template>
    <div
      :class="
        slots.navigation
          ? 'grid min-h-0 min-w-0 flex-1 gap-6 lg:grid-cols-[var(--settings-navigation-width)_minmax(0,1fr)]'
          : 'mx-auto w-full max-w-3xl space-y-6'
      "
      :style="
        slots.navigation ? { '--settings-navigation-width': props.navigationWidth } : undefined
      "
    >
      <nav v-if="$slots.navigation" class="lg:sticky lg:top-6 lg:h-fit">
        <slot name="navigation" />
      </nav>
      <main :class="slots.navigation ? 'flex min-h-0 min-w-0 flex-col gap-6' : 'min-w-0 space-y-6'">
        <slot />
      </main>
    </div>
  </PageShell>
</template>
