export type WorkflowConditionRule = {
  variable: string
  operator: (typeof workflowConditionOperators)[number]
  value: string
}
export type WorkflowConditionGroups = WorkflowConditionRule[][]

export const workflowConditionOperators = [
  'truthy',
  '==',
  '!=',
  '>',
  '>=',
  '<',
  '<=',
  'contains',
] as const

export function parseWorkflowCondition(expression: string): WorkflowConditionGroups | null {
  if (!expression.trim()) return [[{ variable: '', operator: 'truthy', value: '' }]]
  const groups: WorkflowConditionGroups = []
  for (const group of expression.split('||')) {
    const rules: WorkflowConditionRule[] = []
    for (const term of group.split('&&')) {
      const text = term.trim()
      const comparison = /^([a-zA-Z0-9_.\-[\]]+)\s*(===|==|!==|!=|>=|<=|>|<)\s*(.+)$/.exec(text)
      const contains = /^([a-zA-Z0-9_.\-[\]]+)\s+contains\s+(.+)$/i.exec(text)
      if (comparison || contains) {
        const [, variable, operator, value] = comparison ?? [
          contains![0],
          contains![1],
          'contains',
          contains![2],
        ]
        rules.push({
          variable: variable!,
          operator: (operator === '==='
            ? '=='
            : operator === '!=='
              ? '!='
              : operator!) as WorkflowConditionRule['operator'],
          value: value!.replace(/^['"]|['"]$/g, '').trim(),
        })
      } else if (/^[a-zA-Z0-9_.\-[\]]+$/.test(text)) {
        rules.push({ variable: text, operator: 'truthy', value: '' })
      } else return null
    }
    groups.push(rules)
  }
  return groups
}

export function serializeWorkflowCondition(groups: WorkflowConditionGroups): string {
  return groups
    .map((group) =>
      group
        .map((rule) =>
          rule.operator === 'truthy'
            ? rule.variable.trim()
            : `${rule.variable.trim()} ${rule.operator} "${rule.value}"`
        )
        .join(' && ')
    )
    .join(' || ')
}
