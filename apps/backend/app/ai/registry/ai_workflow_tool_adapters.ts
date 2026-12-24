import { randomUUID } from 'node:crypto'

import db from '@adonisjs/lucid/services/db'

import type { AgentTool } from '#ai/agent'

export interface WorkflowToolDescriptor {
  name: string
  label: string
  description: string
  parameters: Record<string, unknown>
}

interface WorkflowToolAdapter {
  label?: string
  description?: string
  describeParameters?: (context: {
    baseParameters: Record<string, unknown>
    loadKnowledgeDocumentOptions: () => Promise<Array<{ value: number; label: string }>>
  }) => Promise<Record<string, unknown>>
  prepareExecution?: (input: {
    args: Record<string, unknown>
    variables: Record<string, unknown>
    tools: AgentTool[]
    signal?: AbortSignal
  }) => Promise<Record<string, unknown>>
}

function fallbackKnowledgeQuery(
  args: Record<string, unknown>,
  variables: Record<string, unknown>
): Record<string, unknown> {
  if (args.query) return args
  const fallbackQuery =
    (typeof variables.prompt === 'string' && variables.prompt.trim()) ||
    (typeof variables.lastOutput === 'string' && variables.lastOutput.trim()) ||
    ''
  return fallbackQuery ? { ...args, query: fallbackQuery } : args
}

const workflowToolAdapters: Record<string, WorkflowToolAdapter> = {
  search_knowledge_catalog: {
    label: '查找知识文档',
    description: '根据问题查找当前会话可访问的候选知识文档，供后续选择并检索正文。',
    async describeParameters() {
      return {
        type: 'object',
        required: ['query'],
        properties: {
          query: {
            type: 'string',
            title: '检索关键词',
            description: '输入要查找的问题或关键词，可点击下方变量引用上游内容',
            default: '{{prompt}}',
          },
          limit: {
            type: 'integer',
            title: '返回条数',
            description: '最多返回几篇候选文档，例如 5',
            default: 5,
          },
        },
      }
    },
    async prepareExecution({ args, variables }) {
      return fallbackKnowledgeQuery(args, variables)
    },
  },
  search_knowledge: {
    label: '检索文档内容',
    description: '在已选知识文档中检索与问题相关的正文片段，作为回答依据。',
    async describeParameters({ loadKnowledgeDocumentOptions }) {
      const docOptions = await loadKnowledgeDocumentOptions()
      return {
        type: 'object',
        required: ['query'],
        properties: {
          query: {
            type: 'string',
            title: '检索关键词',
            description: '输入要检索正文的问题或关键词',
            default: '{{prompt}}',
          },
          documentIds: {
            type: 'array',
            title: '选择知识文档（可选）',
            description: '点选要检索的知识文档；不选时自动按关键词查找匹配文档',
            options: docOptions,
          },
          limit: {
            type: 'integer',
            title: '返回片段数',
            description: '最多返回几段正文摘录，例如 5',
            default: 5,
          },
        },
      }
    },
    async prepareExecution({ args, variables, tools, signal }) {
      const nextArgs = { ...fallbackKnowledgeQuery(args, variables) }
      const catalogTool = tools.find((item) => item.name === 'search_knowledge_catalog')
      if (catalogTool && typeof nextArgs.query === 'string' && nextArgs.query.trim()) {
        const catalogResult = await catalogTool.execute(
          `wf-call-${randomUUID()}`,
          {
            query: nextArgs.query,
            limit: typeof nextArgs.limit === 'number' ? nextArgs.limit : 5,
          },
          signal
        )
        const hasDocIds = Array.isArray(nextArgs.documentIds) && nextArgs.documentIds.length > 0
        if (!hasDocIds) {
          const details = catalogResult.details as
            | { sources?: Array<{ documentId?: unknown }> }
            | undefined
          const ids = (details?.sources ?? [])
            .map((s) => Number(s.documentId))
            .filter((id) => Number.isSafeInteger(id) && id > 0)
          if (ids.length > 0) {
            nextArgs.documentIds = ids
          }
        }
      }
      return nextArgs
    },
  },
  read_pdf_attachment: {
    label: '读取 PDF 附件',
    description: '读取当前会话中用户已授权的 PDF，需要配置 MinerU。',
  },
}

export function createWorkflowToolDescriptorLoader() {
  let cachedDocOptions: Promise<Array<{ value: number; label: string }>> | null = null
  const loadKnowledgeDocumentOptions = () => {
    if (!cachedDocOptions) {
      cachedDocOptions = db
        .from('knowledge_documents')
        .select('id', 'title')
        .orderBy('updated_at', 'desc')
        .limit(50)
        .then((docs) => docs.map((doc) => ({ value: doc.id, label: doc.title })))
        .catch(() => [])
    }
    return cachedDocOptions
  }

  return async (tool: AgentTool): Promise<WorkflowToolDescriptor> => {
    const adapter = workflowToolAdapters[tool.name]
    const baseParameters = tool.parameters as Record<string, unknown>
    const parameters = adapter?.describeParameters
      ? await adapter.describeParameters({ baseParameters, loadKnowledgeDocumentOptions })
      : baseParameters
    return {
      name: tool.name,
      label: adapter?.label ?? tool.label ?? tool.name,
      description: adapter?.description ?? tool.description,
      parameters,
    }
  }
}

export async function prepareWorkflowToolArgs(input: {
  toolName: string
  args: Record<string, unknown>
  variables: Record<string, unknown>
  tools: AgentTool[]
  signal?: AbortSignal
}): Promise<Record<string, unknown>> {
  const adapter = workflowToolAdapters[input.toolName]
  if (!adapter?.prepareExecution) return input.args
  return adapter.prepareExecution({
    args: input.args,
    variables: input.variables,
    tools: input.tools,
    signal: input.signal,
  })
}
