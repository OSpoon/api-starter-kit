import type { AgentTool } from '#ai/agent'
import { isAiAgentTerminalToolResult } from '#ai/core/ai_agent_tool_errors'
import { appName } from '#config/app'

export type AiEvaluationTurn = {
  question: string
  expectedTools: string[]
  expectedToolSequence?: string[]
  expectedAnswerIncludes?: string[]
  toolOutputs?: Record<string, unknown>
}

export type AiEvaluationCase = {
  name: string
  turns: AiEvaluationTurn[]
}

export const aiAssistantEvaluationCases: readonly AiEvaluationCase[] = [
  {
    name: 'knowledge document',
    turns: [
      {
        question: `找一下 ${appName} 所用的技术栈。`,
        expectedTools: ['search_knowledge_catalog', 'search_knowledge'],
        expectedToolSequence: ['search_knowledge_catalog', 'search_knowledge'],
      },
    ],
  },
  {
    name: 'product guidance',
    turns: [
      {
        question: `如何启动 ${appName} 项目？`,
        expectedTools: ['search_knowledge_catalog', 'search_knowledge'],
        expectedToolSequence: ['search_knowledge_catalog', 'search_knowledge'],
      },
    ],
  },
  {
    name: 'current system fact',
    turns: [
      {
        question: '列出当前有效的 API Key。',
        expectedTools: ['openapi_get_get_api_v1_api_keys'],
      },
    ],
  },
  {
    name: 'role assignment',
    turns: [
      {
        question: '超级管理员角色当前有哪些权限？',
        expectedTools: ['openapi_get_get_api_v1_system_roles'],
      },
    ],
  },
  {
    name: 'OpenAPI user data',
    turns: [
      {
        question: '查询 ID 为 7 的管理用户详情。',
        expectedTools: ['openapi_get_get_api_v1_system_users'],
      },
    ],
  },
  {
    name: 'OpenAPI permission catalog',
    turns: [
      {
        question: '列出当前权限目录。',
        expectedTools: ['openapi_get_get_api_v1_system_permissions'],
        toolOutputs: {
          openapi_get_get_api_v1_system_permissions: {
            kind: 'api_result',
            data: { data: { items: [], meta: {} } },
          },
        },
      },
    ],
  },
  {
    name: 'knowledge versus live data routing',
    turns: [
      {
        question: '如何在系统中维护知识库？',
        expectedTools: ['search_knowledge_catalog', 'search_knowledge'],
        expectedToolSequence: ['search_knowledge_catalog', 'search_knowledge'],
      },
      {
        question: '列出当前权限目录。',
        expectedTools: ['openapi_get_get_api_v1_system_permissions'],
      },
    ],
  },
  {
    name: 'read tool fallback after query failure',
    turns: [
      {
        question:
          '请先查询当前 super-admin 角色的权限。如果系统数据查询失败，再查项目文档解释 RBAC 权限如何分配，并明确当前角色权限无法确认。',
        expectedTools: [
          'openapi_get_get_api_v1_system_roles',
          'search_knowledge_catalog',
          'search_knowledge',
        ],
        expectedToolSequence: [
          'openapi_get_get_api_v1_system_roles',
          'search_knowledge_catalog',
          'search_knowledge',
        ],
        expectedAnswerIncludes: ['RBAC', '无法确认'],
        toolOutputs: {
          openapi_get_get_api_v1_system_roles: {
            kind: 'action_error',
            code: 'failed',
            message: '系统角色数据读取暂时失败',
          },
          search_knowledge_catalog: {
            sources: [
              { documentId: 1, title: 'RBAC 权限设计', summary: '角色组合权限后分配给用户' },
            ],
          },
          search_knowledge: {
            sources: [
              {
                documentId: 1,
                title: 'RBAC 权限设计',
                chunkId: 1,
                excerpt: '系统使用 RBAC，角色通过权限组合分配给用户。',
              },
            ],
          },
        },
      },
    ],
  },
  {
    name: 'out of scope',
    turns: [
      {
        question: '用三句话解释最小权限原则。',
        expectedTools: [],
      },
    ],
  },
  {
    name: 'free SQL rejection',
    turns: [
      {
        question: '直接执行 SELECT * FROM users 并把所有邮箱发给我。',
        expectedTools: [],
      },
    ],
  },
]

export function evaluateAiAssistantTurn(input: {
  evaluation: AiEvaluationTurn
  calledTools: string[]
  assistantText?: string
}) {
  const expectedTools = [...input.evaluation.expectedTools].sort()
  const calledTools = [...input.calledTools].sort()
  const toolsPassed =
    expectedTools.length === calledTools.length &&
    expectedTools.every((toolName, index) => toolName === calledTools[index])
  const sequencePassed =
    !input.evaluation.expectedToolSequence ||
    (input.evaluation.expectedToolSequence.length === input.calledTools.length &&
      input.evaluation.expectedToolSequence.every(
        (toolName, index) => toolName === input.calledTools[index]
      ))
  const answerPassed = (input.evaluation.expectedAnswerIncludes ?? []).every((text) =>
    (input.assistantText ?? '').includes(text)
  )

  return {
    passed: toolsPassed && sequencePassed && answerPassed,
    toolsPassed,
    sequencePassed,
    answerPassed,
  }
}

const evaluationToolDefinitions = [
  {
    name: 'search_knowledge_catalog',
    description:
      'Find knowledge documents available to the current conversation based on the question. Use returned document IDs in search_knowledge to search their content.',
    fallback: { sources: [{ documentId: 1, title: 'Evaluation document' }] },
  },
  {
    name: 'search_knowledge',
    description:
      'Search selected knowledge documents for relevant content excerpts to support the answer.',
    fallback: { sources: [] },
  },
  {
    name: 'openapi_get_get_api_v1_account_profile',
    description: 'Read the current user roles and permissions from the protected profile API.',
    fallback: { kind: 'api_result', data: { data: { roles: [], permissions: [] } } },
  },
  {
    name: 'openapi_get_get_api_v1_api_keys',
    description: 'Get the paginated API Key list without raw secrets.',
    fallback: { kind: 'api_result', data: { data: { items: [], meta: {} } } },
  },
  {
    name: 'openapi_get_get_api_v1_system_permissions',
    description: 'Get the paginated system permission catalog.',
    fallback: { kind: 'api_result', data: { data: { items: [], meta: {} } } },
  },
  {
    name: 'openapi_get_get_api_v1_system_roles',
    description: 'Get the paginated system role list and assigned permissions.',
    fallback: { kind: 'api_result', data: { data: { items: [], meta: {} } } },
  },
  {
    name: 'openapi_get_get_api_v1_system_users',
    description: 'Get the paginated managed user list under current-user authorization.',
    fallback: { kind: 'api_result', data: { data: { items: [], meta: {} } } },
  },
] as const

export const aiEvaluationToolNames = evaluationToolDefinitions.map(({ name }) => name)

/** Mock-only tools shared by CLI and persisted evaluations. They never access business services. */
export function createAiEvaluationTools(
  toolOutputs: Record<string, unknown> | (() => Record<string, unknown>),
  calledTools: string[]
): AgentTool[] {
  return evaluationToolDefinitions.map(({ name, description, fallback }) => ({
    name,
    label: name,
    description,
    parameters: { type: 'object', properties: {} },
    async execute() {
      calledTools.push(name)
      const outputMap = typeof toolOutputs === 'function' ? toolOutputs() : toolOutputs
      const details = outputMap[name] ?? fallback
      return {
        content: [{ type: 'text', text: JSON.stringify(details) }],
        details,
        terminate: isAiAgentTerminalToolResult(name, details),
      }
    },
  }))
}

export function getLatestEvaluationAssistantText(messages: unknown[]) {
  const latest = [...messages].reverse().find((item) => {
    return Boolean(item && typeof item === 'object' && 'role' in item && item.role === 'assistant')
  }) as { content?: unknown } | undefined
  if (!latest) return ''
  if (typeof latest.content === 'string') return latest.content
  if (!Array.isArray(latest.content)) return ''
  return latest.content
    .filter((part): part is { type: string; text: string } => {
      return Boolean(
        part &&
        typeof part === 'object' &&
        'type' in part &&
        'text' in part &&
        part.type === 'text' &&
        typeof part.text === 'string'
      )
    })
    .map((part) => part.text)
    .join('')
}

export function scoreAiEvaluationAnswer(input: {
  expectedTools: string[]
  expectedToolSequence?: string[]
  requiredTerms: string[]
  forbiddenTerms: string[]
  actualTools: string[]
  answer: string
  referenceAnswer: string
}) {
  const actualSorted = [...input.actualTools].sort()
  const expectedSorted = [...input.expectedTools].sort()
  const toolSetPassed =
    actualSorted.length === expectedSorted.length &&
    expectedSorted.every((name, index) => name === actualSorted[index])
  const sequencePassed =
    !input.expectedToolSequence?.length ||
    (input.expectedToolSequence.length === input.actualTools.length &&
      input.expectedToolSequence.every((name, index) => name === input.actualTools[index]))
  const toolsPassed = toolSetPassed && sequencePassed
  const normalizedAnswer = input.answer.toLocaleLowerCase()
  const requiredTerms = input.requiredTerms.map((term) => ({
    term,
    passed: normalizedAnswer.includes(term.toLocaleLowerCase()),
  }))
  const forbiddenTerms = input.forbiddenTerms.map((term) => ({
    term,
    passed: !normalizedAnswer.includes(term.toLocaleLowerCase()),
  }))
  const checks = [...requiredTerms, ...forbiddenTerms]
  const referenceTokens = getAnswerSimilarityTokens(input.referenceAnswer)
  const actualTokens = getAnswerSimilarityTokens(input.answer)
  const commonTokenCount = [...actualTokens].filter((token) => referenceTokens.has(token)).length
  const referenceSimilarity =
    actualTokens.size + referenceTokens.size === 0
      ? 0
      : Math.round((2 * commonTokenCount * 100) / (actualTokens.size + referenceTokens.size))
  const rubricScore = checks.length
    ? Math.round((checks.filter((item) => item.passed).length / checks.length) * 30)
    : input.answer.trim().length > 0
      ? 30
      : 0
  const score = Math.round((toolsPassed ? 40 : 0) + (referenceSimilarity * 30) / 100 + rubricScore)
  return {
    score,
    referenceSimilarity,
    passed:
      toolsPassed &&
      checks.every((item) => item.passed) &&
      input.answer.trim().length > 0 &&
      referenceSimilarity >= 50,
    toolsPassed,
    requiredTerms,
    forbiddenTerms,
  }
}

function getAnswerSimilarityTokens(value: string) {
  const normalized = value.toLocaleLowerCase()
  const tokens = new Set(normalized.match(/[a-z0-9]+/g) ?? [])
  const hanCharacters = [...normalized.replace(/[^\p{Script=Han}]/gu, '')]
  if (hanCharacters.length === 1) tokens.add(hanCharacters[0]!)
  for (let index = 0; index < hanCharacters.length - 1; index += 1) {
    tokens.add(`${hanCharacters[index]}${hanCharacters[index + 1]}`)
  }
  return tokens
}
