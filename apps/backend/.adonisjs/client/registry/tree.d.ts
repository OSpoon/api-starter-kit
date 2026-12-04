/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  health: {
    show: typeof routes['health.show']
    ready: typeof routes['health.ready']
  }
  openapi: {
    html: typeof routes['openapi.html']
    json: typeof routes['openapi.json']
    yaml: typeof routes['openapi.yaml']
  }
  auth: {
    signup: typeof routes['auth.signup']
    login: typeof routes['auth.login']
    github: {
      redirect: typeof routes['auth.github.redirect']
      callback: typeof routes['auth.github.callback']
      exchange: typeof routes['auth.github.exchange']
      complete: typeof routes['auth.github.complete']
    }
    2Fa: {
      verify: typeof routes['auth.2fa.verify']
    }
  }
  profile: {
    profile: {
      show: typeof routes['profile.profile.show']
      changePassword: typeof routes['profile.profile.change_password']
      disableTwoFactor: typeof routes['profile.profile.disable_two_factor']
    }
    github: {
      unlink: typeof routes['profile.github.unlink']
      link: typeof routes['profile.github.link']
    }
    2Fa: {
      generate: typeof routes['profile.2fa.generate']
      enable: typeof routes['profile.2fa.enable']
    }
    channelIdentities: {
      bind: typeof routes['profile.channel_identities.bind']
      unbindWecom: typeof routes['profile.channel_identities.unbind_wecom']
      unbindFeishu: typeof routes['profile.channel_identities.unbind_feishu']
      unbindDingtalk: typeof routes['profile.channel_identities.unbind_dingtalk']
    }
    accessTokens: {
      destroy: typeof routes['profile.access_tokens.destroy']
    }
  }
  dashboard: {
    overview: typeof routes['dashboard.overview']
  }
  apiKeys: {
    index: typeof routes['api_keys.index']
    store: typeof routes['api_keys.store']
    update: typeof routes['api_keys.update']
    destroy: typeof routes['api_keys.destroy']
  }
  aiEvaluations: {
    index: typeof routes['ai_evaluations.index']
    runsIndex: typeof routes['ai_evaluations.runs_index']
    caseHistory: typeof routes['ai_evaluations.case_history']
    showRun: typeof routes['ai_evaluations.show_run']
    importConversation: typeof routes['ai_evaluations.import_conversation']
    store: typeof routes['ai_evaluations.store']
    update: typeof routes['ai_evaluations.update']
    destroy: typeof routes['ai_evaluations.destroy']
    run: typeof routes['ai_evaluations.run']
  }
  aiAutomations: {
    index: typeof routes['ai_automations.index']
    preview: typeof routes['ai_automations.preview']
    show: typeof routes['ai_automations.show']
    store: typeof routes['ai_automations.store']
    update: typeof routes['ai_automations.update']
    setEnabled: typeof routes['ai_automations.set_enabled']
    destroy: typeof routes['ai_automations.destroy']
    runNow: typeof routes['ai_automations.run_now']
  }
  llmConfig: {
    legacy: {
      show: typeof routes['llm-config.legacy.show']
      update: typeof routes['llm-config.legacy.update']
      test: typeof routes['llm-config.legacy.test']
    }
  }
  agentConfigurations: {
    show: typeof routes['agent_configurations.show']
    updateConfiguration: typeof routes['agent_configurations.update_configuration']
    updateMineruConfiguration: typeof routes['agent_configurations.update_mineru_configuration']
    skills: typeof routes['agent_configurations.skills']
    extensions: typeof routes['agent_configurations.extensions']
    installExtension: typeof routes['agent_configurations.install_extension']
    removeExtension: typeof routes['agent_configurations.remove_extension']
    installSkills: typeof routes['agent_configurations.install_skills']
    installSkillZip: typeof routes['agent_configurations.install_skill_zip']
    updateSkill: typeof routes['agent_configurations.update_skill']
    removeSkill: typeof routes['agent_configurations.remove_skill']
    mcpServers: typeof routes['agent_configurations.mcp_servers']
    mcpConfiguration: typeof routes['agent_configurations.mcp_configuration']
    updateMcpConfiguration: typeof routes['agent_configurations.update_mcp_configuration']
    updateMcpServer: typeof routes['agent_configurations.update_mcp_server']
    updateMcpToolExecutionMode: typeof routes['agent_configurations.update_mcp_tool_execution_mode']
    discoverMcpTools: typeof routes['agent_configurations.discover_mcp_tools']
  }
  agentConfig: {
    llm: {
      show: typeof routes['agent-config.llm.show']
      update: typeof routes['agent-config.llm.update']
      test: typeof routes['agent-config.llm.test']
    }
  }
  imConfigurations: {
    index: typeof routes['im_configurations.index']
    store: typeof routes['im_configurations.store']
    update: typeof routes['im_configurations.update']
  }
  knowledgeDocuments: {
    index: typeof routes['knowledge_documents.index']
    metadataPreview: typeof routes['knowledge_documents.metadata_preview']
    store: typeof routes['knowledge_documents.store']
    storeBatch: typeof routes['knowledge_documents.store_batch']
    update: typeof routes['knowledge_documents.update']
    reindex: typeof routes['knowledge_documents.reindex']
    destroy: typeof routes['knowledge_documents.destroy']
  }
  systemStatus: {
    show: typeof routes['system_status.show']
    aiOverview: typeof routes['system_status.ai_overview']
  }
  backendLogs: {
    live: typeof routes['backend_logs.live']
  }
  users: {
    index: typeof routes['users.index']
    store: typeof routes['users.store']
    update: typeof routes['users.update']
    resetPassword: typeof routes['users.reset_password']
    destroy: typeof routes['users.destroy']
  }
  roles: {
    catalog: typeof routes['roles.catalog']
    index: typeof routes['roles.index']
    store: typeof routes['roles.store']
    update: typeof routes['roles.update']
    destroy: typeof routes['roles.destroy']
  }
  permissions: {
    catalog: typeof routes['permissions.catalog']
    index: typeof routes['permissions.index']
  }
  auditLogs: {
    index: typeof routes['audit_logs.index']
  }
  mediaImages: {
    upload: typeof routes['media_images.upload']
    show: typeof routes['media_images.show']
  }
  aiChat: {
    skills: typeof routes['ai_chat.skills']
    index: typeof routes['ai_chat.index']
    usage: typeof routes['ai_chat.usage']
    store: typeof routes['ai_chat.store']
    show: typeof routes['ai_chat.show']
    transcribe: typeof routes['ai_chat.transcribe']
    sendMessage: typeof routes['ai_chat.send_message']
    showMessageImage: typeof routes['ai_chat.show_message_image']
    steer: typeof routes['ai_chat.steer']
    followUp: typeof routes['ai_chat.follow_up']
    confirmAiAgentAction: typeof routes['ai_chat.confirm_ai_agent_action']
    cancelAiAgentAction: typeof routes['ai_chat.cancel_ai_agent_action']
    confirmAiAgentActionStream: typeof routes['ai_chat.confirm_ai_agent_action_stream']
    cancelAiAgentActionStream: typeof routes['ai_chat.cancel_ai_agent_action_stream']
    destroy: typeof routes['ai_chat.destroy']
  }
  integrations: {
    aiChat: {
      aiChat: {
        skills: typeof routes['integrations.ai_chat.ai_chat.skills']
        index: typeof routes['integrations.ai_chat.ai_chat.index']
        usage: typeof routes['integrations.ai_chat.ai_chat.usage']
        store: typeof routes['integrations.ai_chat.ai_chat.store']
        show: typeof routes['integrations.ai_chat.ai_chat.show']
        transcribe: typeof routes['integrations.ai_chat.ai_chat.transcribe']
        sendMessage: typeof routes['integrations.ai_chat.ai_chat.send_message']
        showMessageImage: typeof routes['integrations.ai_chat.ai_chat.show_message_image']
        steer: typeof routes['integrations.ai_chat.ai_chat.steer']
        followUp: typeof routes['integrations.ai_chat.ai_chat.follow_up']
        confirmAiAgentAction: typeof routes['integrations.ai_chat.ai_chat.confirm_ai_agent_action']
        cancelAiAgentAction: typeof routes['integrations.ai_chat.ai_chat.cancel_ai_agent_action']
        destroy: typeof routes['integrations.ai_chat.ai_chat.destroy']
      }
    }
  }
  embed: {
    aiChat: {
      aiChat: {
        skills: typeof routes['embed.ai_chat.ai_chat.skills']
        index: typeof routes['embed.ai_chat.ai_chat.index']
        usage: typeof routes['embed.ai_chat.ai_chat.usage']
        store: typeof routes['embed.ai_chat.ai_chat.store']
        show: typeof routes['embed.ai_chat.ai_chat.show']
        transcribe: typeof routes['embed.ai_chat.ai_chat.transcribe']
        sendMessage: typeof routes['embed.ai_chat.ai_chat.send_message']
        showMessageImage: typeof routes['embed.ai_chat.ai_chat.show_message_image']
        steer: typeof routes['embed.ai_chat.ai_chat.steer']
        followUp: typeof routes['embed.ai_chat.ai_chat.follow_up']
        confirmAiAgentAction: typeof routes['embed.ai_chat.ai_chat.confirm_ai_agent_action']
        cancelAiAgentAction: typeof routes['embed.ai_chat.ai_chat.cancel_ai_agent_action']
        destroy: typeof routes['embed.ai_chat.ai_chat.destroy']
      }
    }
  }
}
