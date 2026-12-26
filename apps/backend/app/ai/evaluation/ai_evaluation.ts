import type { AgentTool } from '#ai/agent'
import {
  describeOpenApiTool,
  getOpenApiAgentOperations,
} from '#ai/registry/ai_agent_openapi_tool_registry'
import { createAiAgentTools } from '#ai/registry/ai_agent_tool_registry'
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
    name: 'resolve named role permission IDs',
    turns: [
      {
        question: '查一下角色 reviewer 绑定了哪些权限，请列出权限编码。',
        expectedTools: [
          'openapi_get_get_api_v1_system_roles',
          'openapi_get_get_api_v1_system_permissions',
        ],
        expectedToolSequence: [
          'openapi_get_get_api_v1_system_roles',
          'openapi_get_get_api_v1_system_permissions',
        ],
        expectedAnswerIncludes: ['roles:read'],
        toolOutputs: {
          openapi_get_get_api_v1_system_roles: {
            kind: 'api_result',
            data: {
              data: {
                items: [{ id: 7, code: 'reviewer', name: '审核员', permissionIds: [11] }],
                meta: { total: 1, lastPage: 1 },
              },
            },
          },
          openapi_get_get_api_v1_system_permissions: {
            kind: 'api_result',
            data: {
              data: {
                items: [{ id: 11, code: 'roles:read', name: '查看角色' }],
                meta: { total: 1, lastPage: 1 },
              },
            },
          },
        },
      },
    ],
  },
  {
    name: 'empty knowledge catalog',
    turns: [
      {
        question: '项目文档里有哪些归档保留期限的规定？',
        expectedTools: ['search_knowledge_catalog'],
        toolOutputs: { search_knowledge_catalog: { sources: [] } },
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

const emptyPage = {
  kind: 'api_result',
  data: { data: { items: [], meta: { total: 0, lastPage: 1, currentPage: 1 } } },
}
const evaluationDefaults: Record<string, unknown> = {
  search_knowledge_catalog: { sources: [{ documentId: 1, title: 'Evaluation document' }] },
  search_knowledge: { sources: [] },
  openapi_get_get_api_v1_account_profile: {
    kind: 'api_result',
    data: { data: { roles: [], permissions: [] } },
  },
  openapi_get_get_api_v1_api_keys: emptyPage,
  openapi_get_get_api_v1_system_permissions: emptyPage,
  openapi_get_get_api_v1_system_roles: emptyPage,
  openapi_get_get_api_v1_system_users: emptyPage,
}

export const aiEvaluationToolNames = Object.keys(evaluationDefaults)

// Copy only declarations. Evaluations must never inherit a live executor or confirmation hook.
export async function getEvaluationToolDefinitions() {
  const knowledge = createAiAgentTools({
    userId: 0,
    conversationId: 0,
    agentRunId: 'evaluation',
    capabilityMode: 'knowledge-only',
  })
  const operations = await getOpenApiAgentOperations()
  const reads = operations
    .filter((op) => op.method === 'GET' && aiEvaluationToolNames.includes(op.name))
    .map((op) => describeOpenApiTool(op, 'direct'))
  return aiEvaluationToolNames.map((name) => {
    const definition = [...knowledge, ...reads].find((tool) => tool.name === name)
    if (!definition) throw new Error('Missing evaluation tool: ' + name)
    const { description, parameters, executionMode } = definition
    return { name, description, parameters, executionMode }
  })
}

export function createAiEvaluationTools(
  definitions: Awaited<ReturnType<typeof getEvaluationToolDefinitions>>,
  toolOutputs: () => Record<string, unknown>
): AgentTool[] {
  return definitions.map((definition) => ({
    ...definition,
    async execute() {
      const { name } = definition
      const details = toolOutputs()[name] ?? evaluationDefaults[name]
      return { content: [{ type: 'text', text: JSON.stringify(details) }], details }
    },
  }))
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
