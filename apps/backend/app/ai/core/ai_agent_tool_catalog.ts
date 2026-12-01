export const builtInAiAgentToolNames = [
  'search_knowledge_catalog',
  'search_knowledge',
  'read_pdf_attachment',
] as const

export type BuiltInAiAgentToolName = (typeof builtInAiAgentToolNames)[number]

export type AiAgentToolMode = 'direct' | 'confirm'
