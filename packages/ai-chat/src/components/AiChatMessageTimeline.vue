<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { CodeBlock, CodeBlockContent } from '@api-starter-kit/ui/code-block'
import { ScrollArea } from '@api-starter-kit/ui/scroll-area'
import { Spinner } from '@api-starter-kit/ui/spinner'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@api-starter-kit/ui/trace'
import { Activity, CircleAlert, CircleCheck, ListChecks } from '@lucide/vue'
import { toRef } from 'vue'

import { type AiChatTimelineMessage, useAiChatTimeline } from '../composables/useAiChatTimeline'

const props = defineProps<{ message: AiChatTimelineMessage; currentTime?: number }>()
const { t } = useI18n()
const message = toRef(props, 'message')
const currentTime = toRef(props, 'currentTime')
const {
  timelineOpen,
  setTimelineOpen,
  steps,
  timelineStatus,
  timelineSummary,
  hasVisibleContent,
  activePhaseLabel,
} = useAiChatTimeline(message, currentTime)
</script>

<template>
  <Trace v-if="hasVisibleContent" class="mt-1">
    <TraceCollapsible :open="timelineOpen" :unmount-on-hide="false" @update:open="setTimelineOpen">
      <TraceCollapsibleTrigger>
        <TraceLine :status="timelineStatus">
          <TraceIcon>
            <Spinner v-if="timelineStatus === 'running'" />
            <CircleAlert v-else-if="timelineStatus === 'error'" />
            <CircleCheck v-else />
          </TraceIcon>
          <TraceTitle>{{ t('ai_chat.timeline.title') }}</TraceTitle>
          <TraceDescription v-if="timelineSummary">{{ timelineSummary }}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>

      <TraceCollapsibleContent>
        <ScrollArea class="max-h-[320px] pr-2">
          <Trace class="gap-1.5">
            <template v-for="step in steps" :key="step.key">
              <TraceCollapsible v-if="step.kind === 'plan'" default-open>
                <TraceCollapsibleTrigger>
                  <TraceLine :status="step.status">
                    <TraceIcon>
                      <Spinner v-if="step.status === 'running'" />
                      <ListChecks v-else />
                    </TraceIcon>
                    <TraceTitle>{{ t('ai_chat.timeline.plan') }}</TraceTitle>
                    <TraceDescription>{{ step.progress }}</TraceDescription>
                  </TraceLine>
                </TraceCollapsibleTrigger>
                <TraceCollapsibleContent>
                  <Trace class="gap-1">
                    <TraceLine v-for="sub in step.steps" :key="sub.key" :status="sub.status">
                      <TraceIcon>
                        <Spinner v-if="sub.status === 'running'" />
                        <component :is="sub.icon" v-else />
                      </TraceIcon>
                      <TraceTitle :title="sub.label">{{ sub.label }}</TraceTitle>
                      <TraceDescription v-if="sub.duration">{{ sub.duration }}</TraceDescription>
                    </TraceLine>
                  </Trace>
                </TraceCollapsibleContent>
              </TraceCollapsible>

              <TraceCollapsible v-else-if="step.kind === 'thought'">
                <TraceCollapsibleTrigger>
                  <TraceLine :status="step.status">
                    <TraceIcon>
                      <Spinner v-if="step.status === 'running'" />
                      <Activity v-else />
                    </TraceIcon>
                    <TraceTitle>{{ step.label }}</TraceTitle>
                  </TraceLine>
                </TraceCollapsibleTrigger>
                <TraceCollapsibleContent>
                  <p class="text-sm wrap-anywhere whitespace-pre-wrap">{{ step.text }}</p>
                </TraceCollapsibleContent>
              </TraceCollapsible>

              <TraceCollapsible v-else-if="step.kind === 'tool' && step.expandable">
                <TraceCollapsibleTrigger>
                  <TraceLine :status="step.status">
                    <TraceIcon>
                      <Spinner v-if="step.isSpinning" />
                      <component :is="step.icon" v-else />
                    </TraceIcon>
                    <TraceTitle :title="step.label">{{ step.label }}</TraceTitle>
                    <TraceDescription v-if="step.duration">{{ step.duration }}</TraceDescription>
                  </TraceLine>
                </TraceCollapsibleTrigger>
                <TraceCollapsibleContent class="space-y-2 text-xs">
                  <p v-if="step.item.detail?.templateCode">
                    {{
                      t('ai_chat.timeline.query_template', {
                        code: step.item.detail.templateCode,
                      })
                    }}
                  </p>
                  <p
                    v-if="
                      step.item.detail?.parameterSummary?.length && !step.item.detail.inputPreview
                    "
                  >
                    {{
                      t('ai_chat.timeline.tool_parameters', {
                        parameters: step.item.detail.parameterSummary
                          .map(({ name, type }) => `${name} (${type})`)
                          .join(', '),
                      })
                    }}
                  </p>
                  <p v-if="step.item.detail?.resultCount != null">
                    {{
                      t('ai_chat.timeline.results_count', { count: step.item.detail.resultCount })
                    }}
                  </p>
                  <template
                    v-for="preview in ['inputPreview', 'outputPreview'] as const"
                    :key="preview"
                  >
                    <div v-if="step.item.detail?.[preview]">
                      <p class="mb-1 font-medium">{{ t(`ai_chat.timeline.${preview}`) }}</p>
                      <CodeBlock
                        size="sm"
                        :variant="step.item.state === 'error' ? 'destructive' : 'default'"
                      >
                        <CodeBlockContent :wrap="true" class="max-h-64">{{
                          step.item.detail[preview]
                        }}</CodeBlockContent>
                      </CodeBlock>
                    </div>
                  </template>
                </TraceCollapsibleContent>
              </TraceCollapsible>

              <TraceLine v-else-if="step.kind === 'tool'" :status="step.status">
                <TraceIcon>
                  <Spinner v-if="step.isSpinning" />
                  <component :is="step.icon" v-else />
                </TraceIcon>
                <TraceTitle :title="step.label">{{ step.label }}</TraceTitle>
                <TraceDescription v-if="step.description">{{ step.description }}</TraceDescription>
                <TraceDescription v-if="step.duration">{{ step.duration }}</TraceDescription>
              </TraceLine>

              <TraceLine v-else :status="step.status">
                <TraceIcon><component :is="step.icon" /></TraceIcon>
                <TraceTitle :title="step.label">{{ step.label }}</TraceTitle>
                <TraceDescription v-if="step.kind === 'run' && step.usageText">
                  {{ step.usageText }}
                </TraceDescription>
              </TraceLine>
            </template>

            <TraceLine v-if="steps.length === 0 && activePhaseLabel" status="running">
              <TraceIcon><Spinner /></TraceIcon>
              <TraceTitle>{{ activePhaseLabel }}</TraceTitle>
            </TraceLine>
          </Trace>
        </ScrollArea>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  </Trace>
</template>
