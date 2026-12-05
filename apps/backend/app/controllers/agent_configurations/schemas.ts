import type { ApiBodySchema, ApiSchema } from '../../openapi/response_schemas.js'

export const toolSettingSchema: ApiSchema = {
  type: 'object',
  required: ['code', 'enabled', 'mode', 'modeConfigurable', 'requiresConfirmation'],
  properties: {
    code: { type: 'string' },
    enabled: { type: 'boolean' },
    mode: { type: 'string', enum: ['direct', 'confirm'] },
    modeConfigurable: { type: 'boolean' },
    requiresConfirmation: { type: 'boolean' },
  },
}

export const mineruStatusSchema: ApiSchema = {
  type: 'object',
  required: ['source', 'maskedToken'],
  properties: {
    source: { type: 'string', nullable: true, enum: ['web'] },
    maskedToken: { type: 'string', nullable: true },
  },
}

export const skillSchema: ApiSchema = {
  type: 'object',
  required: ['code', 'name', 'description', 'enabled', 'updatedAt'],
  properties: {
    code: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    enabled: { type: 'boolean' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
}

export const piExtensionPackageSchema: ApiSchema = {
  type: 'object',
  required: ['source', 'name', 'version', 'installedVersion', 'installed', 'updatedAt'],
  properties: {
    source: { type: 'string' },
    name: { type: 'string' },
    version: { type: 'string' },
    installedVersion: { type: 'string', nullable: true },
    installed: { type: 'boolean' },
    updatedAt: { type: 'string', format: 'date-time', nullable: true },
  },
}

export const mcpServerSchema: ApiSchema = {
  type: 'object',
  required: [
    'id',
    'name',
    'description',
    'timeout',
    'type',
    'command',
    'args',
    'cwd',
    'url',
    'enabled',
    'environmentConfigured',
    'headersConfigured',
    'updatedAt',
  ],
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string', nullable: true },
    timeout: { type: 'number', nullable: true, minimum: 0 },
    type: { type: 'string', enum: ['stdio', 'http'] },
    command: { type: 'string', nullable: true },
    args: { type: 'array', items: { type: 'string' } },
    cwd: { type: 'string', nullable: true },
    url: { type: 'string', nullable: true },
    enabled: { type: 'boolean' },
    environmentConfigured: { type: 'boolean' },
    headersConfigured: { type: 'boolean' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
}

export const configurationResponseSchema: ApiSchema = {
  type: 'object',
  required: ['tools', 'openapi', 'mineru'],
  properties: {
    tools: { type: 'array', items: toolSettingSchema },
    openapi: {
      type: 'object',
      required: ['enabled', 'methodModes'],
      properties: {
        enabled: { type: 'boolean' },
        methodModes: {
          type: 'object',
          required: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
          properties: {
            GET: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
            POST: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
            PUT: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
            PATCH: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
            DELETE: { type: 'string', enum: ['disabled', 'direct', 'confirm'] },
          },
        },
      },
    },
    mineru: mineruStatusSchema,
  },
}

export const agentConfigurationsSchemas: { updateMineruConfigurationBody: ApiBodySchema } = {
  updateMineruConfigurationBody: {
    type: 'object',
    anyOf: [{ required: ['token'] }, { required: ['enable'] }],
    properties: {
      token: { type: 'string', nullable: true, writeOnly: true, minLength: 1, maxLength: 1024 },
      enable: { type: 'boolean', description: '保存 Token 时启用 PDF 读取工具' },
    },
  },
}

export const extensionsSchemas: { installExtension: ApiSchema; removeExtension: ApiSchema } = {
  installExtension: {
    type: 'object',
    required: ['source', 'name', 'version'],
    properties: {
      source: { type: 'string' },
      name: { type: 'string' },
      version: { type: 'string' },
    },
  },
  removeExtension: {
    type: 'object',
    required: ['source', 'name', 'version', 'removed'],
    properties: {
      source: { type: 'string' },
      name: { type: 'string' },
      version: { type: 'string' },
      removed: { type: 'boolean', enum: [true] },
    },
  },
}

export const mcpSchemas: { mcpConfiguration: ApiSchema; updateMcpConfiguration: ApiSchema } = {
  mcpConfiguration: {
    type: 'object',
    required: ['mcpServers'],
    properties: {
      mcpServers: {
        type: 'object',
        additionalProperties: {
          oneOf: [
            {
              type: 'object',
              required: ['id', 'type', 'command', 'args', 'cwd', 'environmentKeys', 'headerNames'],
              properties: {
                id: { type: 'string', format: 'uuid' },
                type: { type: 'string', enum: ['stdio'] },
                description: { type: 'string' },
                enabled: { type: 'boolean' },
                timeout: { type: 'number', minimum: 0, exclusiveMinimum: true },
                command: { type: 'string' },
                args: { type: 'array', items: { type: 'string' } },
                cwd: { type: 'string', nullable: true },
                inheritEnv: { type: 'boolean' },
                stderr: { type: 'string', enum: ['pipe', 'inherit'] },
                environmentKeys: { type: 'array', items: { type: 'string' } },
                headerNames: { type: 'array', items: { type: 'string' } },
                maxMessageBytes: { type: 'integer', minimum: 1 },
                maxStderrBytes: { type: 'integer', minimum: 1 },
                closeTimeoutMs: { type: 'integer', minimum: 0 },
              },
            },
            {
              type: 'object',
              required: ['id', 'type', 'url', 'environmentKeys', 'headerNames'],
              properties: {
                id: { type: 'string', format: 'uuid' },
                type: { type: 'string', enum: ['http', 'streamable-http'] },
                description: { type: 'string' },
                enabled: { type: 'boolean' },
                timeout: { type: 'number', minimum: 0, exclusiveMinimum: true },
                url: { type: 'string', format: 'uri' },
                environmentKeys: { type: 'array', items: { type: 'string' } },
                headerNames: { type: 'array', items: { type: 'string' } },
                openGetStream: { type: 'boolean' },
                maxMessageBytes: { type: 'integer', minimum: 1 },
                reconnect: {
                  type: 'object',
                  properties: {
                    initialDelayMs: { type: 'integer', minimum: 0 },
                    maxDelayMs: { type: 'integer', minimum: 0 },
                    maxRetries: { type: 'integer', minimum: 0 },
                  },
                },
              },
            },
          ],
        },
      },
    },
  },
  updateMcpConfiguration: {
    type: 'object',
    required: ['items'],
    properties: { items: { type: 'array', items: mcpServerSchema } },
  },
}

export const skillsSchemas: {
  installSkills: ApiSchema
  installSkillZipBody: ApiBodySchema
  installSkillZip: ApiSchema
  removeSkill: ApiSchema
} = {
  installSkills: {
    type: 'object',
    required: ['installed'],
    properties: { installed: { type: 'array', items: { type: 'string' } } },
  },
  installSkillZipBody: {
    type: 'object',
    required: ['file'],
    properties: {
      file: { type: 'string', format: 'binary', description: '单次请求体最大 20 MB。' },
    },
  },
  installSkillZip: {
    type: 'object',
    required: ['installed'],
    properties: { installed: { type: 'array', items: { type: 'string' } } },
  },
  removeSkill: {
    type: 'object',
    required: ['code', 'removed'],
    properties: { code: { type: 'string' }, removed: { type: 'boolean', enum: [true] } },
  },
}

export const toolsSchemas: {
  updateMcpToolExecutionModeBody: ApiBodySchema
  updateMcpToolExecutionMode: ApiSchema
  discoverMcpTools: ApiSchema
} = {
  updateMcpToolExecutionModeBody: {
    type: 'object',
    required: ['toolName', 'mode'],
    properties: {
      toolName: {
        type: 'string',
        minLength: 1,
        maxLength: 256,
        pattern: /^[^\0]+$/.source,
      },
      mode: { type: 'string', enum: ['direct', 'confirm'] },
    },
  },
  updateMcpToolExecutionMode: {
    type: 'object',
    required: ['toolName', 'mode'],
    properties: {
      toolName: { type: 'string' },
      mode: { type: 'string', enum: ['direct', 'confirm'] },
    },
  },
  discoverMcpTools: {
    type: 'object',
    required: ['tools', 'capabilities', 'server'],
    properties: {
      capabilities: {
        type: 'object',
        required: ['tools', 'resources', 'prompts'],
        properties: {
          tools: { type: 'boolean' },
          resources: { type: 'boolean' },
          prompts: { type: 'boolean' },
        },
      },
      tools: {
        type: 'array',
        items: {
          type: 'object',
          required: ['name', 'description', 'inputSchema', 'readOnlyHint', 'executionMode'],
          properties: {
            name: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            inputSchema: { type: 'object', additionalProperties: true },
            outputSchema: { type: 'object', additionalProperties: true },
            annotations: { type: 'object', additionalProperties: true },
            execution: { type: 'object', additionalProperties: true },
            meta: { type: 'object', additionalProperties: true },
            readOnlyHint: { type: 'boolean' },
            executionMode: { type: 'string', enum: ['direct', 'confirm'] },
          },
        },
      },
      server: mcpServerSchema,
    },
  },
}
