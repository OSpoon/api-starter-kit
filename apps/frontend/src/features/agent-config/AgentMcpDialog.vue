<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@api-starter-kit/ui/select'
import { Eye, EyeOff, Plus, Trash2 } from '@lucide/vue'

import {
  type AgentMcpDialogEmit,
  type AgentMcpDialogProps,
  useAgentMcpDialogForm,
} from '@/features/agent-config/useAgentMcpDialogForm'

const props = defineProps<AgentMcpDialogProps>()
const { t } = useI18n()
const emit = defineEmits<AgentMcpDialogEmit>()
const {
  visibleSecrets,
  clearEnvironment,
  clearHeaders,
  form,
  args,
  argumentFields,
  environmentFields,
  headerFields,
  savedEnvironmentNames,
  savedHeaderNames,
  applyServerInput,
  handlePaste,
  toggleSecret,
  toggleClearSecrets,
  addEnvironment,
  addHeader,
  removeEnvironment,
  removeHeader,
  submit,
} = useAgentMcpDialogForm(props, emit)
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <FormDialogContent
      :title="t(serverName ? 'agent_config.mcp_edit_server' : 'agent_config.mcp_add_server')"
      class="max-h-[85vh] sm:max-w-xl"
    >
      <form
        class="flex min-h-0 flex-1 flex-col overflow-hidden"
        novalidate
        @submit.prevent="submit"
      >
        <div class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          <fieldset :disabled="saving" class="m-0 min-w-0 space-y-5 border-0 px-6 py-4">
            <FormField v-slot="{ componentField }" name="quickInput" :validate-on-blur="false">
              <FormItem>
                <FormLabel>{{ t('agent_config.mcp_quick_input') }}</FormLabel>
                <FormControl>
                  <Input
                    v-bind="componentField"
                    autocomplete="off"
                    :placeholder="t('agent_config.mcp_quick_input_placeholder')"
                    @paste="handlePaste"
                    @blur="applyServerInput()"
                  />
                </FormControl>
                <p class="text-sm text-muted-foreground">
                  {{ t('agent_config.mcp_quick_input_hint') }}
                </p>
                <FormMessage />
              </FormItem>
            </FormField>

            <div class="space-y-4">
              <FormField v-slot="{ componentField }" name="type" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('agent_config.mcp_server_type') }}</FormLabel>
                  <Select v-bind="componentField">
                    <FormControl>
                      <SelectTrigger class="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="stdio">{{ t('agent_config.mcp_type_stdio') }}</SelectItem>
                      <SelectItem value="http">{{ t('agent_config.mcp_type_http') }}</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              </FormField>

              <FormField v-slot="{ componentField }" name="name" :validate-on-blur="false">
                <FormItem>
                  <FormLabel>{{ t('agent_config.mcp_name') }}</FormLabel>
                  <FormControl>
                    <Input v-bind="componentField" autocomplete="off" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>

              <template v-if="form.values.type === 'stdio'">
                <FormField v-slot="{ componentField }" name="command" :validate-on-blur="false">
                  <FormItem>
                    <FormLabel>{{ t('agent_config.mcp_executable') }}</FormLabel>
                    <FormControl>
                      <Input v-bind="componentField" autocomplete="off" placeholder="npx" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                </FormField>

                <section class="space-y-2" :aria-label="t('agent_config.mcp_arguments')">
                  <h3 class="text-sm font-medium">{{ t('agent_config.mcp_arguments') }}</h3>
                  <div
                    v-for="(field, index) in argumentFields"
                    :key="field.key"
                    class="flex items-end gap-2"
                  >
                    <FormField
                      v-slot="{ componentField }"
                      :name="`args[${index}].value`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0 flex-1">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            :placeholder="
                              t('agent_config.mcp_argument_label', { index: index + 1 })
                            "
                            :aria-label="t('agent_config.mcp_argument_label', { index: index + 1 })"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="h-9"
                      :aria-label="t('agent_config.mcp_remove_argument', { index: index + 1 })"
                      @click="args.remove(index)"
                    >
                      <Trash2 class="size-4" />{{ t('agent_config.mcp_remove_row') }}
                    </Button>
                  </div>
                  <Button type="button" variant="ghost" size="sm" @click="args.push({ value: '' })">
                    <Plus class="size-4" />{{ t('agent_config.mcp_add_argument') }}
                  </Button>
                </section>

                <section class="space-y-2" :aria-label="t('agent_config.mcp_environment')">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-sm font-medium">{{ t('agent_config.mcp_environment') }}</h3>
                    <Button
                      v-if="environmentConfigured && serverName && form.values.type === 'stdio'"
                      type="button"
                      variant="ghost"
                      size="sm"
                      @click="toggleClearSecrets"
                    >
                      {{
                        clearEnvironment
                          ? t('common.cancel')
                          : t('agent_config.mcp_clear_saved_values')
                      }}
                    </Button>
                  </div>
                  <p
                    v-if="environmentConfigured && serverName"
                    class="text-xs text-muted-foreground"
                  >
                    {{ t('agent_config.mcp_saved_secret_hint') }}
                    <span v-if="clearEnvironment">{{
                      t('agent_config.mcp_secret_will_clear')
                    }}</span>
                  </p>
                  <div
                    v-for="(field, index) in environmentFields"
                    :key="field.key"
                    class="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]"
                  >
                    <FormField
                      v-slot="{ componentField }"
                      :name="`env[${index}].name`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            autocomplete="off"
                            :readonly="
                              savedEnvironmentNames.includes(form.values.env[index]?.name ?? '')
                            "
                            :placeholder="t('agent_config.mcp_key_label')"
                            :aria-label="`${t('agent_config.mcp_key_label')} ${index + 1}`"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <FormField
                      v-slot="{ componentField }"
                      :name="`env[${index}].value`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            :type="visibleSecrets.has(String(field.key)) ? 'text' : 'password'"
                            autocomplete="new-password"
                            :placeholder="
                              savedEnvironmentNames.includes(form.values.env[index]?.name ?? '')
                                ? t('agent_config.mcp_saved_value_placeholder')
                                : t('agent_config.mcp_value_label')
                            "
                            :aria-label="`${t('agent_config.mcp_value_label')} ${index + 1}`"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <Button
                      v-if="form.values.env[index]?.value"
                      type="button"
                      variant="ghost"
                      size="icon"
                      :aria-label="
                        visibleSecrets.has(String(field.key))
                          ? t('agent_config.mcp_hide_value')
                          : t('agent_config.mcp_show_value')
                      "
                      :title="
                        visibleSecrets.has(String(field.key))
                          ? t('agent_config.mcp_hide_value')
                          : t('agent_config.mcp_show_value')
                      "
                      @click="toggleSecret(String(field.key))"
                    >
                      <EyeOff v-if="visibleSecrets.has(String(field.key))" class="size-4" />
                      <Eye v-else class="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="h-9"
                      :aria-label="t('agent_config.mcp_remove_environment', { index: index + 1 })"
                      @click="removeEnvironment(index)"
                    >
                      <Trash2 class="size-4" />{{ t('agent_config.mcp_remove_row') }}
                    </Button>
                  </div>
                  <Button type="button" variant="ghost" size="sm" @click="addEnvironment">
                    <Plus class="size-4" />{{ t('agent_config.mcp_add_environment') }}
                  </Button>
                </section>
              </template>

              <template v-else>
                <FormField v-slot="{ componentField }" name="url" :validate-on-blur="false">
                  <FormItem>
                    <FormLabel>{{ t('agent_config.mcp_server_url') }}</FormLabel>
                    <FormControl>
                      <Input
                        v-bind="componentField"
                        autocomplete="url"
                        placeholder="https://example.com/mcp"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                </FormField>
                <p class="text-xs text-muted-foreground">
                  {{ t('agent_config.mcp_shared_configuration_hint') }}
                </p>

                <section class="space-y-2" :aria-label="t('agent_config.mcp_headers')">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-sm font-medium">{{ t('agent_config.mcp_headers') }}</h3>
                    <Button
                      v-if="headersConfigured && serverName && form.values.type === 'http'"
                      type="button"
                      variant="ghost"
                      size="sm"
                      @click="toggleClearSecrets"
                    >
                      {{
                        clearHeaders ? t('common.cancel') : t('agent_config.mcp_clear_saved_values')
                      }}
                    </Button>
                  </div>
                  <p v-if="headersConfigured && serverName" class="text-xs text-muted-foreground">
                    {{ t('agent_config.mcp_saved_secret_hint') }}
                    <span v-if="clearHeaders">{{ t('agent_config.mcp_secret_will_clear') }}</span>
                  </p>
                  <div
                    v-for="(field, index) in headerFields"
                    :key="field.key"
                    class="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]"
                  >
                    <FormField
                      v-slot="{ componentField }"
                      :name="`headers[${index}].name`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            autocomplete="off"
                            :readonly="
                              savedHeaderNames.includes(form.values.headers[index]?.name ?? '')
                            "
                            :placeholder="t('agent_config.mcp_key_label')"
                            :aria-label="`${t('agent_config.mcp_key_label')} ${index + 1}`"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <FormField
                      v-slot="{ componentField }"
                      :name="`headers[${index}].value`"
                      :validate-on-blur="false"
                    >
                      <FormItem class="min-w-0">
                        <FormControl>
                          <Input
                            v-bind="componentField"
                            :type="visibleSecrets.has(String(field.key)) ? 'text' : 'password'"
                            autocomplete="new-password"
                            :placeholder="
                              savedHeaderNames.includes(form.values.headers[index]?.name ?? '')
                                ? t('agent_config.mcp_saved_value_placeholder')
                                : t('agent_config.mcp_value_label')
                            "
                            :aria-label="`${t('agent_config.mcp_value_label')} ${index + 1}`"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <Button
                      v-if="form.values.headers[index]?.value"
                      type="button"
                      variant="ghost"
                      size="icon"
                      :aria-label="
                        visibleSecrets.has(String(field.key))
                          ? t('agent_config.mcp_hide_value')
                          : t('agent_config.mcp_show_value')
                      "
                      :title="
                        visibleSecrets.has(String(field.key))
                          ? t('agent_config.mcp_hide_value')
                          : t('agent_config.mcp_show_value')
                      "
                      @click="toggleSecret(String(field.key))"
                    >
                      <EyeOff v-if="visibleSecrets.has(String(field.key))" class="size-4" />
                      <Eye v-else class="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="h-9"
                      :aria-label="t('agent_config.mcp_remove_header', { index: index + 1 })"
                      @click="removeHeader(index)"
                    >
                      <Trash2 class="size-4" />{{ t('agent_config.mcp_remove_row') }}
                    </Button>
                  </div>
                  <Button type="button" variant="ghost" size="sm" @click="addHeader">
                    <Plus class="size-4" />{{ t('agent_config.mcp_add_header') }}
                  </Button>
                </section>
              </template>
            </div>
          </fieldset>
        </div>

        <FormDialogFooter>
          <Button
            type="button"
            variant="ghost"
            :disabled="saving"
            @click="emit('update:open', false)"
          >
            {{ t('common.cancel') }}
          </Button>
          <Button type="submit" :disabled="saving">
            {{ saving ? t('common.saving') : serverName ? t('common.save') : t('common.add') }}
          </Button>
        </FormDialogFooter>
      </form>
    </FormDialogContent>
  </Dialog>
</template>
