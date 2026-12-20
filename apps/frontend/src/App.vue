<script setup lang="ts">
import 'vue-sonner/style.css'

import { Toaster } from '@api-starter-kit/ui/sonner'

import ErrorBoundary from '@/components/common/ErrorBoundary.vue'
import { useWebUpdateNotification } from '@/composables/useWebUpdateNotification'

useWebUpdateNotification()
</script>

<template>
  <ErrorBoundary>
    <RouterView />
  </ErrorBoundary>
  <Toaster closeButton closeButtonPosition="top-right" />
</template>
