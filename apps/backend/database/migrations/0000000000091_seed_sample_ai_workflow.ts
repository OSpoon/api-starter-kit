import { BaseSchema } from '@adonisjs/lucid/schema'

const SAMPLE_CODE = 'sample-full-workflow'

export default class extends BaseSchema {
  async up() {
    const [owner] = await this.db
      .from('users')
      .whereNull('disabled_at')
      .orderBy('id', 'asc')
      .select('id')
      .limit(1)

    if (!owner) return

    const now = new Date()
    const graph = {
      nodes: [
        {
          id: 'start-1',
          type: 'start',
          label: '开始',
          position: { x: 80, y: 200 },
          data: {},
        },
        {
          id: 'llm-1',
          type: 'llm',
          label: 'AI 摘要分析',
          position: { x: 450, y: 200 },
          data: {
            prompt: '请根据以下内容输出简明摘要与重点结论：{{prompt}}',
            outputKey: 'summary',
          },
        },
        {
          id: 'tool-1',
          type: 'tool',
          label: '检索知识目录',
          position: { x: 820, y: 200 },
          data: {
            toolName: 'search_knowledge_catalog',
            argsTemplate: '{}',
          },
        },
        {
          id: 'condition-1',
          type: 'condition',
          label: '结果有效性判断',
          position: { x: 1190, y: 200 },
          data: {
            expression: 'summary',
          },
        },
        {
          id: 'confirm-1',
          type: 'confirm',
          label: '人工审批放行',
          position: { x: 1560, y: 100 },
          data: {
            prompt: '请确认摘要与知识检索结果无误后放行输出？',
          },
        },
        {
          id: 'end-1',
          type: 'end',
          label: '输出结果',
          position: { x: 1930, y: 200 },
          data: {
            output: '{{lastOutput}}',
          },
        },
      ],
      edges: [
        { id: 'e-start-llm', source: 'start-1', target: 'llm-1' },
        { id: 'e-llm-tool', source: 'llm-1', target: 'tool-1' },
        { id: 'e-tool-condition', source: 'tool-1', target: 'condition-1' },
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
      .table('ai_workflows')
      .insert({
        user_id: owner.id,
        code: SAMPLE_CODE,
        name: '全节点示例工作流',
        description: '涵盖开始、LLM、工具调用、条件双分支、人工确认与结束节点的开箱即用示例',
        status: 'published',
        version: 1,
        graph: JSON.stringify(graph),
        created_at: now,
        updated_at: now,
      })
      .onConflict('code')
      .merge({
        name: '全节点示例工作流',
        description: '涵盖开始、LLM、工具调用、条件双分支、人工确认与结束节点的开箱即用示例',
        status: 'published',
        graph: JSON.stringify(graph),
        deleted_at: null,
        updated_at: now,
      })
  }

  async down() {
    await this.db.from('ai_workflows').where('code', SAMPLE_CODE).delete()
  }
}
