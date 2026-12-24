import { z } from 'zod'

import { workflowConditionOperators } from './workflowConditions'

type Translate = (key: string) => string

export function workflowInputsSchema(t: Translate) {
  return z.object({
    fields: z
      .array(
        z.object({
          key: z.string().trim().min(1, t('ai_workflows.canvas.validation_input_key')),
          label: z.string().trim().min(1, t('ai_workflows.canvas.validation_input_label')),
          type: z.enum(['string', 'number', 'boolean', 'json']),
          required: z.boolean().optional(),
          defaultValue: z.string().optional(),
          description: z.string().optional(),
        })
      )
      .superRefine((fields, context) => {
        const keys = new Set<string>()
        fields.forEach((field, index) => {
          if (keys.has(field.key))
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: [index, 'key'],
              message: t('ai_workflows.canvas.validation_input_duplicate'),
            })
          keys.add(field.key)
        })
      }),
  })
}

export function workflowConditionsSchema(t: Translate) {
  return z.object({
    groups: z
      .array(
        z
          .array(
            z.object({
              variable: z
                .string()
                .trim()
                .min(1, t('ai_workflows.canvas.validation_condition_variable')),
              operator: z.enum(workflowConditionOperators),
              value: z
                .string()
                .refine(
                  (value) => !value.includes('&&') && !value.includes('||'),
                  t('ai_workflows.canvas.validation_condition_value')
                ),
            })
          )
          .min(1)
      )
      .min(1),
  })
}
