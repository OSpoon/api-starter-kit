<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { shallowRef } from 'vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@api-starter-kit/ui/card'
import { DateTimePicker } from '@api-starter-kit/ui/date-time-picker'
import { Label } from '@api-starter-kit/ui/label'
import { TimePicker } from '@api-starter-kit/ui/time-picker'

import PageShell from '@api-starter-kit/ui/common/PageShell.vue'

const { t } = useI18n()
const selectedTime = shallowRef<Date>()
const selectedTime12 = shallowRef<Date>()
const selectedDateTime = shallowRef<Date>()
</script>

<template>
  <PageShell :title="t('time_picker.title')" :description="t('time_picker.description')">
    <div class="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{{ t('time_picker.time_title') }}</CardTitle>
          <CardDescription>{{ t('time_picker.time_description') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-6">
          <div class="grid gap-2">
            <TimePicker
              id="time-picker-preview"
              v-model:date="selectedTime"
              with-seconds
              with-labels
            />
            <p class="text-sm text-muted-foreground">
              {{ t('time_picker.selected_value') }}
              <span class="font-mono text-foreground">{{ selectedTime?.toString() ?? '—' }}</span>
            </p>
          </div>
          <div class="grid gap-2">
            <TimePicker
              id="time-picker-12-hour-preview"
              v-model:date="selectedTime12"
              with-seconds
              with-period
              with-labels
            />
            <p class="text-sm text-muted-foreground">
              {{ t('time_picker.selected_value') }}
              <span class="font-mono text-foreground">{{ selectedTime12?.toString() ?? '—' }}</span>
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{{ t('time_picker.datetime_title') }}</CardTitle>
          <CardDescription>{{ t('time_picker.datetime_description') }}</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4">
          <div class="grid max-w-md gap-2">
            <Label for="date-time-picker-preview">
              {{ t('time_picker.datetime_label') }}
            </Label>
            <DateTimePicker id="date-time-picker-preview" v-model:date="selectedDateTime" />
          </div>
          <p class="text-sm text-muted-foreground">
            {{ t('time_picker.selected_value') }}
            <span class="font-mono text-foreground">
              {{ selectedDateTime?.toString() ?? '—' }}
            </span>
          </p>
        </CardContent>
      </Card>
    </div>
  </PageShell>
</template>
