/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  health: {
    show: typeof routes['health.show']
    ready: typeof routes['health.ready']
    metrics: typeof routes['health.metrics']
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
    twoFactor: {
      verify: typeof routes['auth.two_factor.verify']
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
    twoFactor: {
      generate: typeof routes['profile.two_factor.generate']
      enable: typeof routes['profile.two_factor.enable']
    }
    accessTokens: {
      destroy: typeof routes['profile.access_tokens.destroy']
    }
    channelIdentities: {
      bind: typeof routes['profile.channel_identities.bind']
      unbindWecom: typeof routes['profile.channel_identities.unbind_wecom']
      unbindFeishu: typeof routes['profile.channel_identities.unbind_feishu']
      unbindDingtalk: typeof routes['profile.channel_identities.unbind_dingtalk']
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
  }
  userSecurity: {
    resetPassword: typeof routes['user_security.reset_password']
    destroy: typeof routes['user_security.destroy']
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
  imConfigurations: {
    index: typeof routes['im_configurations.index']
    store: typeof routes['im_configurations.store']
    update: typeof routes['im_configurations.update']
  }
  aiChatSupport: {
    skills: typeof routes['ai_chat_support.skills']
    usage: typeof routes['ai_chat_support.usage']
    transcribe: typeof routes['ai_chat_support.transcribe']
    speech: typeof routes['ai_chat_support.speech']
  }
  aiChat: {
    index: typeof routes['ai_chat.index']
    store: typeof routes['ai_chat.store']
    show: typeof routes['ai_chat.show']
    updateApprovalMode: typeof routes['ai_chat.update_approval_mode']
    destroy: typeof routes['ai_chat.destroy']
  }
  aiChatMessageSending: {
    sendMessage: typeof routes['ai_chat_message_sending.send_message']
  }
  aiChatMessages: {
    stopMessage: typeof routes['ai_chat_messages.stop_message']
    showMessageImage: typeof routes['ai_chat_messages.show_message_image']
    steer: typeof routes['ai_chat_messages.steer']
    followUp: typeof routes['ai_chat_messages.follow_up']
    respondExtensionUi: typeof routes['ai_chat_messages.respond_extension_ui']
  }
  aiChatConfirmation: {
    confirmAiAgentAction: typeof routes['ai_chat_confirmation.confirm_ai_agent_action']
    cancelAiAgentAction: typeof routes['ai_chat_confirmation.cancel_ai_agent_action']
    confirmAiAgentActionStream: typeof routes['ai_chat_confirmation.confirm_ai_agent_action_stream']
    cancelAiAgentActionStream: typeof routes['ai_chat_confirmation.cancel_ai_agent_action_stream']
  }
  integrations: {
    aiChat: {
      aiChatSupport: {
        skills: typeof routes['integrations.ai_chat.ai_chat_support.skills']
        usage: typeof routes['integrations.ai_chat.ai_chat_support.usage']
        transcribe: typeof routes['integrations.ai_chat.ai_chat_support.transcribe']
        speech: typeof routes['integrations.ai_chat.ai_chat_support.speech']
      }
      aiChat: {
        index: typeof routes['integrations.ai_chat.ai_chat.index']
        store: typeof routes['integrations.ai_chat.ai_chat.store']
        show: typeof routes['integrations.ai_chat.ai_chat.show']
        destroy: typeof routes['integrations.ai_chat.ai_chat.destroy']
      }
      aiChatMessageSending: {
        sendMessage: typeof routes['integrations.ai_chat.ai_chat_message_sending.send_message']
      }
      aiChatMessages: {
        stopMessage: typeof routes['integrations.ai_chat.ai_chat_messages.stop_message']
        showMessageImage: typeof routes['integrations.ai_chat.ai_chat_messages.show_message_image']
        steer: typeof routes['integrations.ai_chat.ai_chat_messages.steer']
        followUp: typeof routes['integrations.ai_chat.ai_chat_messages.follow_up']
        respondExtensionUi: typeof routes['integrations.ai_chat.ai_chat_messages.respond_extension_ui']
      }
      aiChatConfirmation: {
        confirmAiAgentAction: typeof routes['integrations.ai_chat.ai_chat_confirmation.confirm_ai_agent_action']
        cancelAiAgentAction: typeof routes['integrations.ai_chat.ai_chat_confirmation.cancel_ai_agent_action']
      }
    }
  }
  embed: {
    aiChat: {
      aiChatSupport: {
        skills: typeof routes['embed.ai_chat.ai_chat_support.skills']
        usage: typeof routes['embed.ai_chat.ai_chat_support.usage']
        transcribe: typeof routes['embed.ai_chat.ai_chat_support.transcribe']
        speech: typeof routes['embed.ai_chat.ai_chat_support.speech']
      }
      aiChat: {
        index: typeof routes['embed.ai_chat.ai_chat.index']
        store: typeof routes['embed.ai_chat.ai_chat.store']
        show: typeof routes['embed.ai_chat.ai_chat.show']
        destroy: typeof routes['embed.ai_chat.ai_chat.destroy']
      }
      aiChatMessageSending: {
        sendMessage: typeof routes['embed.ai_chat.ai_chat_message_sending.send_message']
      }
      aiChatMessages: {
        stopMessage: typeof routes['embed.ai_chat.ai_chat_messages.stop_message']
        showMessageImage: typeof routes['embed.ai_chat.ai_chat_messages.show_message_image']
        steer: typeof routes['embed.ai_chat.ai_chat_messages.steer']
        followUp: typeof routes['embed.ai_chat.ai_chat_messages.follow_up']
        respondExtensionUi: typeof routes['embed.ai_chat.ai_chat_messages.respond_extension_ui']
      }
      aiChatConfirmation: {
        confirmAiAgentAction: typeof routes['embed.ai_chat.ai_chat_confirmation.confirm_ai_agent_action']
        cancelAiAgentAction: typeof routes['embed.ai_chat.ai_chat_confirmation.cancel_ai_agent_action']
      }
    }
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
  }
  agentConfig: {
    llm: {
      show: typeof routes['agent-config.llm.show']
      ttsReferenceAudio: typeof routes['agent-config.llm.tts-reference-audio']
      update: typeof routes['agent-config.llm.update']
      updateTts: typeof routes['agent-config.llm.update-tts']
      test: typeof routes['agent-config.llm.test']
    }
  }
  agentSkills: {
    skills: typeof routes['agent_skills.skills']
    installSkills: typeof routes['agent_skills.install_skills']
    installSkillZip: typeof routes['agent_skills.install_skill_zip']
    updateSkill: typeof routes['agent_skills.update_skill']
    removeSkill: typeof routes['agent_skills.remove_skill']
  }
  agentExtensions: {
    extensions: typeof routes['agent_extensions.extensions']
    installExtension: typeof routes['agent_extensions.install_extension']
    removeExtension: typeof routes['agent_extensions.remove_extension']
  }
  agentMcpConfigurations: {
    mcpServers: typeof routes['agent_mcp_configurations.mcp_servers']
    mcpConfiguration: typeof routes['agent_mcp_configurations.mcp_configuration']
    updateMcpConfiguration: typeof routes['agent_mcp_configurations.update_mcp_configuration']
    updateMcpServer: typeof routes['agent_mcp_configurations.update_mcp_server']
  }
  agentMcpTools: {
    updateMcpToolExecutionMode: typeof routes['agent_mcp_tools.update_mcp_tool_execution_mode']
    discoverMcpTools: typeof routes['agent_mcp_tools.discover_mcp_tools']
  }
  knowledgeDocuments: {
    index: typeof routes['knowledge_documents.index']
    update: typeof routes['knowledge_documents.update']
    reindex: typeof routes['knowledge_documents.reindex']
    destroy: typeof routes['knowledge_documents.destroy']
  }
  knowledgeDocumentIngestion: {
    metadataPreview: typeof routes['knowledge_document_ingestion.metadata_preview']
    store: typeof routes['knowledge_document_ingestion.store']
    storeBatch: typeof routes['knowledge_document_ingestion.store_batch']
  }
  aiAutomations: {
    index: typeof routes['ai_automations.index']
    preview: typeof routes['ai_automations.preview']
  }
  aiAutomationRuns: {
    show: typeof routes['ai_automation_runs.show']
    runNow: typeof routes['ai_automation_runs.run_now']
  }
  aiAutomationManagement: {
    store: typeof routes['ai_automation_management.store']
    update: typeof routes['ai_automation_management.update']
    setEnabled: typeof routes['ai_automation_management.set_enabled']
    destroy: typeof routes['ai_automation_management.destroy']
  }
  aiWorkflows: {
    index: typeof routes['ai_workflows.index']
    tools: typeof routes['ai_workflows.tools']
    store: typeof routes['ai_workflows.store']
    show: typeof routes['ai_workflows.show']
    update: typeof routes['ai_workflows.update']
    destroy: typeof routes['ai_workflows.destroy']
    publish: typeof routes['ai_workflows.publish']
    versions: typeof routes['ai_workflows.versions']
    rollback: typeof routes['ai_workflows.rollback']
    run: typeof routes['ai_workflows.run']
    runs: typeof routes['ai_workflows.runs']
    resumeRun: typeof routes['ai_workflows.resume_run']
    cancelRun: typeof routes['ai_workflows.cancel_run']
  }
  aiEvaluations: {
    index: typeof routes['ai_evaluations.index']
    importConversation: typeof routes['ai_evaluations.import_conversation']
    store: typeof routes['ai_evaluations.store']
    update: typeof routes['ai_evaluations.update']
    destroy: typeof routes['ai_evaluations.destroy']
  }
  aiEvaluationRuns: {
    runsIndex: typeof routes['ai_evaluation_runs.runs_index']
    caseHistory: typeof routes['ai_evaluation_runs.case_history']
    showRun: typeof routes['ai_evaluation_runs.show_run']
    run: typeof routes['ai_evaluation_runs.run']
  }
  dataSources: {
    index: typeof routes['data_sources.index']
    store: typeof routes['data_sources.store']
    update: typeof routes['data_sources.update']
    destroy: typeof routes['data_sources.destroy']
    test: typeof routes['data_sources.test']
    refreshSchema: typeof routes['data_sources.refresh_schema']
    exportMetadata: typeof routes['data_sources.export_metadata']
    importMetadata: typeof routes['data_sources.import_metadata']
  }
}
