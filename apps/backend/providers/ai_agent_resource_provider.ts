import { closeAllAiAgentMcpClients } from '#ai/agent/mcp/mcp_client'
import { clearAiPrivacySessions } from '#ai/agent/pi/privacy_boundary'
import { resetAiAgentSkillSandbox } from '#services/ai_agent_skill_execution_service'

export default class AiAgentResourceProvider {
  async shutdown() {
    clearAiPrivacySessions()
    await Promise.all([closeAllAiAgentMcpClients(), resetAiAgentSkillSandbox()])
  }
}
