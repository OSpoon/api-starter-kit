import vine from '@vinejs/vine'

const nodeSchema = vine.object({
  id: vine.string().trim().minLength(1).maxLength(120),
  type: vine.enum([
    'start',
    'llm',
    'tool',
    'transform',
    'condition',
    'loop',
    'fail',
    'confirm',
    'end',
  ]),
  label: vine.string().trim().maxLength(120).optional(),
  position: vine.object({
    x: vine.number(),
    y: vine.number(),
  }),
  data: vine.record(vine.any().optional().nullable()).optional(),
})

const edgeSchema = vine.object({
  id: vine.string().trim().minLength(1).maxLength(120),
  source: vine.string().trim().minLength(1).maxLength(120),
  target: vine.string().trim().minLength(1).maxLength(120),
  sourceHandle: vine.string().trim().maxLength(120).nullable().optional(),
  targetHandle: vine.string().trim().maxLength(120).nullable().optional(),
  label: vine.string().trim().maxLength(120).optional(),
  condition: vine.string().trim().maxLength(500).optional(),
})

const graphSchema = vine.object({
  nodes: vine.array(nodeSchema),
  edges: vine.array(edgeSchema),
  viewport: vine
    .object({
      x: vine.number(),
      y: vine.number(),
      zoom: vine.number(),
    })
    .optional(),
})

export const listAiWorkflowsValidator = vine.compile(
  vine.object({
    page: vine.number().min(1).optional(),
    limit: vine.number().min(1).max(100).optional(),
    status: vine.enum(['enabled', 'disabled']).optional(),
    name: vine.string().trim().maxLength(120).optional(),
  })
)

export const createAiWorkflowValidator = vine.compile(
  vine.object({
    code: vine
      .string()
      .trim()
      .minLength(2)
      .maxLength(80)
      .regex(/^[a-z0-9][a-z0-9-_]*$/),
    name: vine.string().trim().minLength(1).maxLength(120),
    description: vine.string().trim().maxLength(1000).nullable().optional(),
    status: vine.enum(['enabled', 'disabled']).optional(),
    graph: graphSchema.optional(),
  })
)

export const updateAiWorkflowValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(1).maxLength(120).optional(),
    description: vine.string().trim().maxLength(1000).nullable().optional(),
    status: vine.enum(['enabled', 'disabled']).optional(),
    graph: graphSchema.optional(),
  })
)

export const runAiWorkflowValidator = vine.compile(
  vine.object({
    input: vine.record(vine.any().optional().nullable()).optional(),
  })
)

export const resumeAiWorkflowRunValidator = vine.compile(
  vine.object({
    approved: vine.boolean(),
    comment: vine.string().trim().maxLength(500).optional(),
    overrideVariables: vine.record(vine.any().optional().nullable()).optional(),
  })
)

export const publishAiWorkflowValidator = vine.compile(
  vine.object({
    note: vine.string().trim().maxLength(500).optional(),
  })
)

export const rollbackAiWorkflowValidator = vine.compile(
  vine.object({
    version: vine.number().min(1),
    publish: vine.boolean().optional(),
  })
)
