<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import CardPageShell from '@api-starter-kit/ui/common/CardPageShell.vue'

const { t } = useI18n()
</script>

<template>
  <CardPageShell :title="t('assistant_embed.invalid_title')">
    <p class="text-sm text-muted-foreground">{{ t('assistant_embed.invalid_description') }}</p>
  </CardPageShell>
</template>
