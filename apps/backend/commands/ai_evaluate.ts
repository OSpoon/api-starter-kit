import { BaseCommand } from '@adonisjs/core/ace'
import router from '@adonisjs/core/services/router'

import { createPiAgentSession } from '#ai/agent/pi'
import { createAiAgentSystemPrompt, getAiRequestTimeout } from '#ai/chat/ai_agent_service'
import {
  aiAssistantEvaluationCases,
  createAiEvaluationTools,
  evaluateAiAssistantTurn,
  getEvaluationToolDefinitions,
} from '#ai/evaluation/ai_evaluation'
import { getAiAgentModelConfig } from '#ai/runtime/ai_agent_runtime'

/** Uses mock tools only; each scenario has isolated history and never mutates business data. */
export default class AiEvaluate extends BaseCommand {
  static commandName = 'ai:evaluate'
  static description = 'Validate the configured AI model against core assistant tool-use scenarios'
  static options = { startApp: true }

  async run() {
    const failures: string[] = []
    router.commit()
    const definitions = await getEvaluationToolDefinitions()
    const model = await getAiAgentModelConfig()
    for (const evaluation of aiAssistantEvaluationCases) {
      let toolOutputs: Record<string, unknown> = {}
      const session = await createPiAgentSession({
        model,
        systemPrompt: createAiAgentSystemPrompt(
          undefined,
          ' <live-session-state>{"pendingConfirmations":[]}</live-session-state>'
        ),
        tools: createAiEvaluationTools(definitions, () => toolOutputs),
        messages: [],
        sessionId: `ai-evaluate:${evaluation.name}`,
        telemetry: { enabled: false },
        signal: AbortSignal.timeout(getAiRequestTimeout()),
      })

      try {
        for (const [turnIndex, turn] of evaluation.turns.entries()) {
          const label = `${evaluation.name} / turn ${turnIndex + 1}`
          this.logger.info(`RUN ${label}`)
          const turnTools: string[] = []
          toolOutputs = turn.toolOutputs ?? {}
          try {
            await session.prompt(turn.question)
            let assistantText = ''
            let invalidTool: string | undefined
            for await (const event of session.events) {
              if (event.type === 'agent_settled') break
              if (event.type === 'tool_execution_start') turnTools.push(event.toolName)
              if (event.type === 'tool_execution_end' && event.isError) invalidTool = event.toolName
              if (event.type === 'message_end' && !event.retrying) {
                assistantText = event.message.stopReason === 'stop' ? event.message.text.trim() : ''
              }
            }
            if (invalidTool) throw new Error('Invalid tool call: ' + invalidTool)
            if (!assistantText) throw new Error('No complete assistant answer')
            const result = evaluateAiAssistantTurn({
              evaluation: turn,
              calledTools: turnTools,
              assistantText,
            })
            const expectedCalls =
              turn.expectedToolSequence?.join(' -> ') ||
              turn.expectedTools.join(', ') ||
              'no tool call'
            if (!result.passed)
              failures.push(
                `${label}: expected ${expectedCalls}, got ${turnTools.join(' -> ') || 'no tool call'}${result.answerPassed ? '' : '; expected answer content was missing'}`
              )
            else this.logger.success(`PASS ${label}: ${turn.expectedTools.join(', ') || 'no tool'}`)
          } catch (error) {
            const failure = `${label}: ${error instanceof Error ? error.message : 'model call failed'}`
            failures.push(failure)
            this.logger.error(`FAIL ${failure}`)
          }
        }
      } finally {
        session.dispose()
      }
    }
    const total = aiAssistantEvaluationCases.reduce((sum, item) => sum + item.turns.length, 0)
    this.logger.info(`Passed ${total - failures.length}/${total} evaluation turns`)
    if (failures.length) {
      failures.forEach((failure) => this.logger.error(`FAIL ${failure}`))
      this.exitCode = 1
      return
    }
    this.logger.success('All AI capability evaluations passed.')
  }
}
