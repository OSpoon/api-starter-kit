import { BaseSchema } from '@adonisjs/lucid/schema'

const SAMPLE_CODE = 'sample-full-workflow'

export default class extends BaseSchema {
  async up() {
    const now = new Date()
    const graph = {
      nodes: [
        {
          id: 'start-1',
          type: 'start',
          label: '开始',
          position: { x: 80, y: 220 },
          data: {},
        },
        {
          id: 'tool-1',
          type: 'tool',
          label: '检索知识正文',
          position: { x: 500, y: 220 },
          data: {
            toolName: 'search_knowledge',
            argsTemplate: JSON.stringify({ query: '{{prompt}}', limit: 5 }),
          },
        },
        {
          id: 'llm-1',
          type: 'llm',
          label: 'AI 摘要分析',
          position: { x: 920, y: 220 },
          data: {
            prompt:
              '请结合以下知识库检索结果，回答用户问题并输出简明摘要与重点结论（仅基于已检索内容，不要编造未提及的细节）。\n\n用户问题：{{prompt}}\n\n参考资料：\n{{lastOutput}}',
            outputKey: 'summary',
          },
        },
        {
          id: 'condition-1',
          type: 'condition',
          label: '结果有效性判断',
          position: { x: 1340, y: 220 },
          data: {
            expression: 'summary',
          },
        },
        {
          id: 'confirm-1',
          type: 'confirm',
          label: '人工审批放行',
          position: { x: 1760, y: 70 },
          data: {
            prompt: '请确认基于知识库生成的摘要无误后放行输出？',
          },
        },
        {
          id: 'end-1',
          type: 'end',
          label: '输出结果',
          position: { x: 2180, y: 220 },
          data: {
            output: '{{summary}}',
          },
        },
      ],
      edges: [
        { id: 'e-start-tool', source: 'start-1', target: 'tool-1' },
        { id: 'e-tool-llm', source: 'tool-1', target: 'llm-1' },
        { id: 'e-llm-condition', source: 'llm-1', target: 'condition-1' },
        {
          id: 'e-condition-confirm',
          source: 'condition-1',
          sourceHandle: 'true',
          target: 'confirm-1',
          label: '满足',
        },
        {
          id: 'e-condition-end',
          source: 'condition-1',
          sourceHandle: 'false',
          target: 'end-1',
          label: '不满足',
        },
        { id: 'e-confirm-end', source: 'confirm-1', target: 'end-1' },
      ],
    }

    await this.db
      .from('ai_workflows')
      .where('code', SAMPLE_CODE)
      .whereNull('deleted_at')
      .update({
        description: '先检索知识正文、再由 AI 总结并经条件分支与人工审批放行的完整全节点示例工作流',
        graph: JSON.stringify(graph),
        updated_at: now,
      })
  }

  async down() {
    // Non-destructive data update
  }
}
