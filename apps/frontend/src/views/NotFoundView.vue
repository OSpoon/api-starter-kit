<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import CardPageShell from '@api-starter-kit/ui/common/CardPageShell.vue'

const { t } = useI18n()
</script>

<template>
  <CardPageShell
    :title="t('not_found.title')"
    :description="t('not_found.desc')"
    card-class="text-center"
    muted
  >
    <Button as-child>
      <RouterLink to="/api-keys">{{ t('not_found.back') }}</RouterLink>
    </Button>
  </CardPageShell>
</template>
