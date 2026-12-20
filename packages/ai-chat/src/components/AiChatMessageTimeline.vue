<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { CodeBlock, CodeBlockContent } from '@api-starter-kit/ui/code-block'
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
  timelineScrollArea,
  timelineSections,
  getTimelineStatus,
  getTimelineSummary,
  isPlanMergedWithTool,
  isMergedToolActive,
  getPlanStatus,
  getPlanProgress,
  getPlanStepIcon,
  getPlanStepLabel,
  getPlanStepDurationMs,
  getPlanStepDurationLabel,
  getTraceStatus,
  isTimelineActive,
  getTimelineIcon,
  getMergedToolIcon,
  getMergedToolStatusLabel,
  getMergedToolDurationLabel,
  getConfirmationPlanForTool,
  getTimelineLabel,
  getTimelineDurationMs,
  getTimelineDurationLabel,
} = useAiChatTimeline(message, currentTime)
</script>

<template>
  <Trace
    v-if="message.role === 'assistant' && message.timeline?.length && timelineSections.length"
    class="mt-1"
  >
    <TraceCollapsible
      v-model:open="timelineOpen"
      :unmount-on-hide="false"
      class="overflow-hidden rounded-md border border-border/60 bg-muted/20 text-xs"
    >
      <TraceCollapsibleTrigger
        class="w-full px-2.5 py-2 text-xs text-muted-foreground hover:bg-muted/50"
      >
        <TraceLine class="w-full text-xs">
          <TraceIcon>
            <Activity v-if="getTimelineStatus(message.timeline) === 'running'" />
            <CircleAlert v-else-if="getTimelineStatus(message.timeline) === 'error'" />
            <CircleCheck v-else />
          </TraceIcon>
          <TraceTitle class="text-xs font-medium">{{ t('ai_chat.timeline.title') }}</TraceTitle>
          <TraceDescription class="ml-auto text-xs text-muted-foreground">
            {{ getTimelineSummary(message.timeline) }}
          </TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent class="my-0 ml-0 border-0 p-0">
        <div
          ref="timelineScrollArea"
          class="max-h-[180px] overflow-y-auto overscroll-contain border-t border-border/60 px-2.5 py-2"
        >
          <Trace class="gap-1 text-xs">
            <template v-for="section in timelineSections" :key="section.key">
              <template
                v-for="(item, index) in section.items"
                :key="`${item.kind}-${item.kind === 'tool' ? (item.callId ?? item.name) : index}`"
              >
                <TraceCollapsible
                  v-if="item.kind === 'plan'"
                  v-show="!isPlanMergedWithTool(item, section.items)"
                  default-open
                >
                  <TraceCollapsibleTrigger>
                    <TraceLine :status="getPlanStatus(item)" class="text-xs">
                      <TraceIcon><ListChecks /></TraceIcon>
                      <TraceTitle>{{ t('ai_chat.timeline.plan') }}</TraceTitle>
                      <TraceDescription class="text-xs text-muted-foreground">
                        {{ getPlanProgress(item) }}
                      </TraceDescription>
                    </TraceLine>
                  </TraceCollapsibleTrigger>
                  <TraceCollapsibleContent>
                    <Trace class="gap-1">
                      <TraceLine
                        v-for="step in item.steps"
                        :key="step.key"
                        :status="step.state === 'done' ? undefined : step.state"
                        class="w-full text-xs"
                        :class="
                          step.state === 'running' ? 'text-foreground' : 'text-muted-foreground'
                        "
                      >
                        <TraceIcon>
                          <component
                            :is="getPlanStepIcon(step)"
                            :class="step.state === 'running' ? 'animate-spin text-primary' : ''"
                          />
                        </TraceIcon>
                        <TraceTitle :title="getPlanStepLabel(step)" class="flex-1">
                          {{ getPlanStepLabel(step) }}
                        </TraceTitle>
                        <TraceDescription
                          v-if="getPlanStepDurationMs(step) !== undefined"
                          class="text-xs text-muted-foreground"
                        >
                          {{ getPlanStepDurationLabel(step) }}
                        </TraceDescription>
                      </TraceLine>
                    </Trace>
                  </TraceCollapsibleContent>
                </TraceCollapsible>
                <TraceLine
                  v-else-if="item.kind === 'model_text'"
                  :status="getTraceStatus(item)"
                  class="w-full items-start text-xs"
                  :class="item.streaming ? 'text-foreground' : 'text-muted-foreground'"
                >
                  <TraceIcon>
                    <component
                      :is="getTimelineIcon(item)"
                      :class="item.streaming ? 'animate-spin text-primary' : ''"
                    />
                  </TraceIcon>
                  <span class="min-w-0 flex-1">
                    <span class="block font-medium">{{ t('ai_chat.timeline.model_text') }}</span>
                    <span class="block wrap-anywhere whitespace-pre-wrap">{{
                      item.text.trim()
                    }}</span>
                  </span>
                </TraceLine>
                <TraceLine
                  v-else-if="
                    item.kind === 'tool' && getConfirmationPlanForTool(item, section.items)
                  "
                  :status="getTraceStatus(item)"
                  class="w-full text-xs"
                  :class="isMergedToolActive(item) ? 'text-foreground' : 'text-muted-foreground'"
                >
                  <TraceIcon>
                    <component
                      :is="getMergedToolIcon(item)"
                      :class="isMergedToolActive(item) ? 'animate-spin text-primary' : ''"
                    />
                  </TraceIcon>
                  <TraceTitle>
                    {{
                      getMergedToolStatusLabel(
                        item,
                        getConfirmationPlanForTool(item, section.items)!
                      )
                    }}
                  </TraceTitle>
                  <TraceDescription
                    class="flex-1 truncate text-xs text-muted-foreground"
                    :title="item.displayName ?? item.detail?.toolName"
                  >
                    {{ item.displayName ?? item.detail?.toolName }}
                  </TraceDescription>
                  <TraceDescription
                    v-if="
                      getMergedToolDurationLabel(
                        item,
                        getConfirmationPlanForTool(item, section.items)!
                      )
                    "
                    class="text-xs text-muted-foreground"
                  >
                    {{
                      getMergedToolDurationLabel(
                        item,
                        getConfirmationPlanForTool(item, section.items)!
                      )
                    }}
                  </TraceDescription>
                </TraceLine>
                <TraceCollapsible
                  v-else-if="
                    item.kind === 'tool' &&
                    (item.detail?.inputPreview ||
                      item.detail?.outputPreview ||
                      item.detail?.templateCode ||
                      item.detail?.parameterSummary?.length ||
                      item.detail?.resultCount != null)
                  "
                  class="min-w-0 flex-1"
                >
                  <TraceCollapsibleTrigger class="w-full">
                    <TraceLine
                      :status="getTraceStatus(item)"
                      class="w-full text-xs"
                      :class="isTimelineActive(item) ? 'text-foreground' : 'text-muted-foreground'"
                    >
                      <TraceIcon>
                        <component
                          :is="getTimelineIcon(item)"
                          :class="isTimelineActive(item) ? 'animate-spin text-primary' : ''"
                        />
                      </TraceIcon>
                      <TraceTitle
                        :title="getTimelineLabel(item, message.timeline ?? [])"
                        class="flex-1"
                      >
                        {{ getTimelineLabel(item, message.timeline ?? []) }}
                      </TraceTitle>
                      <TraceDescription
                        v-if="getTimelineDurationMs(item) !== undefined"
                        class="text-xs text-muted-foreground"
                      >
                        {{ getTimelineDurationLabel(item) }}
                      </TraceDescription>
                    </TraceLine>
                  </TraceCollapsibleTrigger>
                  <TraceCollapsibleContent class="space-y-2 text-xs">
                    <p v-if="item.detail?.templateCode">
                      {{ t('ai_chat.timeline.query_template', { code: item.detail.templateCode }) }}
                    </p>
                    <p v-if="item.detail?.parameterSummary?.length && !item.detail.inputPreview">
                      {{
                        t('ai_chat.timeline.tool_parameters', {
                          parameters: item.detail.parameterSummary
                            .map(({ name, type }) => `${name} (${type})`)
                            .join(', '),
                        })
                      }}
                    </p>
                    <p v-if="item.detail?.resultCount != null">
                      {{ t('ai_chat.timeline.results_count', { count: item.detail.resultCount }) }}
                    </p>
                    <div
                      v-for="preview in ['inputPreview', 'outputPreview'] as const"
                      :key="preview"
                    >
                      <template v-if="item.detail?.[preview]">
                        <p class="mb-1 font-medium">{{ t(`ai_chat.timeline.${preview}`) }}</p>
                        <CodeBlock
                          size="sm"
                          :variant="item.state === 'error' ? 'destructive' : 'default'"
                        >
                          <CodeBlockContent :wrap="true" class="max-h-64">{{
                            item.detail[preview]
                          }}</CodeBlockContent>
                        </CodeBlock>
                      </template>
                    </div>
                  </TraceCollapsibleContent>
                </TraceCollapsible>
                <TraceLine
                  v-else
                  :status="getTraceStatus(item)"
                  class="w-full text-xs"
                  :class="isTimelineActive(item) ? 'text-foreground' : 'text-muted-foreground'"
                >
                  <TraceIcon>
                    <component
                      :is="getTimelineIcon(item)"
                      :class="isTimelineActive(item) ? 'animate-spin text-primary' : ''"
                    />
                  </TraceIcon>
                  <TraceTitle
                    :title="getTimelineLabel(item, message.timeline ?? [])"
                    class="flex-1"
                  >
                    {{ getTimelineLabel(item, message.timeline ?? []) }}
                  </TraceTitle>
                  <TraceDescription
                    v-if="item.kind === 'run'"
                    class="text-xs text-muted-foreground"
                  >
                    {{
                      t('ai_chat.timeline.run_usage', {
                        calls: item.usage.modelCalls,
                        tokens: item.usage.totalTokens,
                      })
                    }}
                    <template v-if="item.usage.compactionCalls">
                      ·
                      {{
                        t('ai_chat.timeline.compaction_calls', {
                          count: item.usage.compactionCalls,
                        })
                      }}
                    </template>
                  </TraceDescription>
                  <TraceDescription
                    v-else-if="getTimelineDurationMs(item) !== undefined"
                    class="text-xs text-muted-foreground"
                  >
                    {{ getTimelineDurationLabel(item) }}
                  </TraceDescription>
                </TraceLine>
              </template>
            </template>
          </Trace>
        </div>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  </Trace>
</template>
