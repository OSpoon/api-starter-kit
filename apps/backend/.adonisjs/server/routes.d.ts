import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'health.show': { paramsTuple?: []; params?: {} }
    'health.ready': { paramsTuple?: []; params?: {} }
    'health.metrics': { paramsTuple?: []; params?: {} }
    'openapi.html': { paramsTuple?: []; params?: {} }
    'openapi.json': { paramsTuple?: []; params?: {} }
    'openapi.yaml': { paramsTuple?: []; params?: {} }
    'auth.signup': { paramsTuple?: []; params?: {} }
    'auth.login': { paramsTuple?: []; params?: {} }
    'auth.github.redirect': { paramsTuple?: []; params?: {} }
    'auth.github.callback': { paramsTuple?: []; params?: {} }
    'auth.github.exchange': { paramsTuple?: []; params?: {} }
    'auth.github.complete': { paramsTuple?: []; params?: {} }
    'auth.two_factor.verify': { paramsTuple?: []; params?: {} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'profile.profile.change_password': { paramsTuple?: []; params?: {} }
    'profile.github.unlink': { paramsTuple?: []; params?: {} }
    'profile.two_factor.generate': { paramsTuple?: []; params?: {} }
    'profile.two_factor.enable': { paramsTuple?: []; params?: {} }
    'profile.profile.disable_two_factor': { paramsTuple?: []; params?: {} }
    'profile.access_tokens.destroy': { paramsTuple?: []; params?: {} }
    'profile.github.link': { paramsTuple?: []; params?: {} }
    'dashboard.overview': { paramsTuple?: []; params?: {} }
    'api_keys.index': { paramsTuple?: []; params?: {} }
    'api_keys.store': { paramsTuple?: []; params?: {} }
    'api_keys.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'api_keys.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'system_status.show': { paramsTuple?: []; params?: {} }
    'system_status.ai_overview': { paramsTuple?: []; params?: {} }
    'backend_logs.live': { paramsTuple?: []; params?: {} }
    'users.index': { paramsTuple?: []; params?: {} }
    'users.store': { paramsTuple?: []; params?: {} }
    'users.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'user_security.reset_password': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'user_security.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'roles.catalog': { paramsTuple?: []; params?: {} }
    'roles.index': { paramsTuple?: []; params?: {} }
    'roles.store': { paramsTuple?: []; params?: {} }
    'roles.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'roles.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'permissions.catalog': { paramsTuple?: []; params?: {} }
    'permissions.index': { paramsTuple?: []; params?: {} }
    'audit_logs.index': { paramsTuple?: []; params?: {} }
    'media_images.upload': { paramsTuple?: []; params?: {} }
    'media_images.show': { paramsTuple: [ParamValue]; params: {'fileName': ParamValue} }
    'profile.channel_identities.bind': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_wecom': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_feishu': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_dingtalk': { paramsTuple?: []; params?: {} }
    'im_configurations.index': { paramsTuple?: []; params?: {} }
    'im_configurations.store': { paramsTuple?: []; params?: {} }
    'im_configurations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_support.skills': { paramsTuple?: []; params?: {} }
    'ai_chat.index': { paramsTuple?: []; params?: {} }
    'ai_chat_support.usage': { paramsTuple?: []; params?: {} }
    'ai_chat.store': { paramsTuple?: []; params?: {} }
    'ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.update_approval_mode': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_support.transcribe': { paramsTuple?: []; params?: {} }
    'ai_chat_support.speech': { paramsTuple?: []; params?: {} }
    'ai_chat_message_sending.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.stop_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'ai_chat_messages.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.respond_extension_ui': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'requestId': ParamValue} }
    'ai_chat_confirmation.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat_confirmation.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat_confirmation.confirm_ai_agent_action_stream': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat_confirmation.cancel_ai_agent_action_stream': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_support.skills': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat_support.usage': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.store': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_support.transcribe': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat_support.speech': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat_message_sending.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.stop_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.respond_extension_ui': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'requestId': ParamValue} }
    'integrations.ai_chat.ai_chat_confirmation.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'integrations.ai_chat.ai_chat_confirmation.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'integrations.ai_chat.ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_support.skills': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat_support.usage': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.store': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_support.transcribe': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat_support.speech': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat_message_sending.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.stop_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'embed.ai_chat.ai_chat_messages.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.respond_extension_ui': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'requestId': ParamValue} }
    'embed.ai_chat.ai_chat_confirmation.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'embed.ai_chat.ai_chat_confirmation.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'embed.ai_chat.ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'llm-config.legacy.show': { paramsTuple?: []; params?: {} }
    'llm-config.legacy.update': { paramsTuple?: []; params?: {} }
    'llm-config.legacy.test': { paramsTuple?: []; params?: {} }
    'agent_configurations.show': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_configuration': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_mineru_configuration': { paramsTuple?: []; params?: {} }
    'agent-config.llm.show': { paramsTuple?: []; params?: {} }
    'agent-config.llm.tts-reference-audio': { paramsTuple?: []; params?: {} }
    'agent-config.llm.update': { paramsTuple?: []; params?: {} }
    'agent-config.llm.update-tts': { paramsTuple?: []; params?: {} }
    'agent-config.llm.test': { paramsTuple?: []; params?: {} }
    'agent_skills.skills': { paramsTuple?: []; params?: {} }
    'agent_extensions.extensions': { paramsTuple?: []; params?: {} }
    'agent_extensions.install_extension': { paramsTuple?: []; params?: {} }
    'agent_extensions.remove_extension': { paramsTuple?: []; params?: {} }
    'agent_skills.install_skills': { paramsTuple?: []; params?: {} }
    'agent_skills.install_skill_zip': { paramsTuple?: []; params?: {} }
    'agent_skills.update_skill': { paramsTuple: [ParamValue]; params: {'code': ParamValue} }
    'agent_skills.remove_skill': { paramsTuple: [ParamValue]; params: {'code': ParamValue} }
    'agent_mcp_configurations.mcp_servers': { paramsTuple?: []; params?: {} }
    'agent_mcp_configurations.mcp_configuration': { paramsTuple?: []; params?: {} }
    'agent_mcp_configurations.update_mcp_configuration': { paramsTuple?: []; params?: {} }
    'agent_mcp_configurations.update_mcp_server': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_mcp_tools.update_mcp_tool_execution_mode': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_mcp_tools.discover_mcp_tools': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'knowledge_documents.index': { paramsTuple?: []; params?: {} }
    'knowledge_document_ingestion.metadata_preview': { paramsTuple?: []; params?: {} }
    'knowledge_document_ingestion.store': { paramsTuple?: []; params?: {} }
    'knowledge_document_ingestion.store_batch': { paramsTuple?: []; params?: {} }
    'knowledge_documents.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'knowledge_documents.reindex': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'knowledge_documents.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.index': { paramsTuple?: []; params?: {} }
    'ai_automations.preview': { paramsTuple?: []; params?: {} }
    'ai_automation_runs.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automation_management.store': { paramsTuple?: []; params?: {} }
    'ai_automation_management.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automation_management.set_enabled': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automation_management.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automation_runs.run_now': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.index': { paramsTuple?: []; params?: {} }
    'ai_workflows.tools': { paramsTuple?: []; params?: {} }
    'ai_workflows.store': { paramsTuple?: []; params?: {} }
    'ai_workflows.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.publish': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.versions': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.rollback': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.run': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.runs': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.resume_run': { paramsTuple: [ParamValue]; params: {'runId': ParamValue} }
    'ai_workflows.cancel_run': { paramsTuple: [ParamValue]; params: {'runId': ParamValue} }
    'ai_evaluations.index': { paramsTuple?: []; params?: {} }
    'ai_evaluation_runs.runs_index': { paramsTuple?: []; params?: {} }
    'ai_evaluation_runs.case_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluation_runs.show_run': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.import_conversation': { paramsTuple?: []; params?: {} }
    'ai_evaluations.store': { paramsTuple?: []; params?: {} }
    'ai_evaluations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluation_runs.run': { paramsTuple?: []; params?: {} }
    'data_sources.index': { paramsTuple?: []; params?: {} }
    'data_sources.store': { paramsTuple?: []; params?: {} }
    'data_sources.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.test': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.refresh_schema': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.export_metadata': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.import_metadata': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  GET: {
    'health.show': { paramsTuple?: []; params?: {} }
    'health.ready': { paramsTuple?: []; params?: {} }
    'health.metrics': { paramsTuple?: []; params?: {} }
    'openapi.html': { paramsTuple?: []; params?: {} }
    'openapi.json': { paramsTuple?: []; params?: {} }
    'openapi.yaml': { paramsTuple?: []; params?: {} }
    'auth.github.redirect': { paramsTuple?: []; params?: {} }
    'auth.github.callback': { paramsTuple?: []; params?: {} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'dashboard.overview': { paramsTuple?: []; params?: {} }
    'api_keys.index': { paramsTuple?: []; params?: {} }
    'system_status.show': { paramsTuple?: []; params?: {} }
    'system_status.ai_overview': { paramsTuple?: []; params?: {} }
    'backend_logs.live': { paramsTuple?: []; params?: {} }
    'users.index': { paramsTuple?: []; params?: {} }
    'roles.catalog': { paramsTuple?: []; params?: {} }
    'roles.index': { paramsTuple?: []; params?: {} }
    'permissions.catalog': { paramsTuple?: []; params?: {} }
    'permissions.index': { paramsTuple?: []; params?: {} }
    'audit_logs.index': { paramsTuple?: []; params?: {} }
    'media_images.show': { paramsTuple: [ParamValue]; params: {'fileName': ParamValue} }
    'im_configurations.index': { paramsTuple?: []; params?: {} }
    'ai_chat_support.skills': { paramsTuple?: []; params?: {} }
    'ai_chat.index': { paramsTuple?: []; params?: {} }
    'ai_chat_support.usage': { paramsTuple?: []; params?: {} }
    'ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'integrations.ai_chat.ai_chat_support.skills': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat_support.usage': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'embed.ai_chat.ai_chat_support.skills': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat_support.usage': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'llm-config.legacy.show': { paramsTuple?: []; params?: {} }
    'agent_configurations.show': { paramsTuple?: []; params?: {} }
    'agent-config.llm.show': { paramsTuple?: []; params?: {} }
    'agent-config.llm.tts-reference-audio': { paramsTuple?: []; params?: {} }
    'agent_skills.skills': { paramsTuple?: []; params?: {} }
    'agent_extensions.extensions': { paramsTuple?: []; params?: {} }
    'agent_mcp_configurations.mcp_servers': { paramsTuple?: []; params?: {} }
    'agent_mcp_configurations.mcp_configuration': { paramsTuple?: []; params?: {} }
    'knowledge_documents.index': { paramsTuple?: []; params?: {} }
    'ai_automations.index': { paramsTuple?: []; params?: {} }
    'ai_automation_runs.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.index': { paramsTuple?: []; params?: {} }
    'ai_workflows.tools': { paramsTuple?: []; params?: {} }
    'ai_workflows.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.versions': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.runs': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.index': { paramsTuple?: []; params?: {} }
    'ai_evaluation_runs.runs_index': { paramsTuple?: []; params?: {} }
    'ai_evaluation_runs.case_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluation_runs.show_run': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.index': { paramsTuple?: []; params?: {} }
    'data_sources.export_metadata': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  HEAD: {
    'health.show': { paramsTuple?: []; params?: {} }
    'health.ready': { paramsTuple?: []; params?: {} }
    'health.metrics': { paramsTuple?: []; params?: {} }
    'openapi.html': { paramsTuple?: []; params?: {} }
    'openapi.json': { paramsTuple?: []; params?: {} }
    'openapi.yaml': { paramsTuple?: []; params?: {} }
    'auth.github.redirect': { paramsTuple?: []; params?: {} }
    'auth.github.callback': { paramsTuple?: []; params?: {} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'dashboard.overview': { paramsTuple?: []; params?: {} }
    'api_keys.index': { paramsTuple?: []; params?: {} }
    'system_status.show': { paramsTuple?: []; params?: {} }
    'system_status.ai_overview': { paramsTuple?: []; params?: {} }
    'backend_logs.live': { paramsTuple?: []; params?: {} }
    'users.index': { paramsTuple?: []; params?: {} }
    'roles.catalog': { paramsTuple?: []; params?: {} }
    'roles.index': { paramsTuple?: []; params?: {} }
    'permissions.catalog': { paramsTuple?: []; params?: {} }
    'permissions.index': { paramsTuple?: []; params?: {} }
    'audit_logs.index': { paramsTuple?: []; params?: {} }
    'media_images.show': { paramsTuple: [ParamValue]; params: {'fileName': ParamValue} }
    'im_configurations.index': { paramsTuple?: []; params?: {} }
    'ai_chat_support.skills': { paramsTuple?: []; params?: {} }
    'ai_chat.index': { paramsTuple?: []; params?: {} }
    'ai_chat_support.usage': { paramsTuple?: []; params?: {} }
    'ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'integrations.ai_chat.ai_chat_support.skills': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat_support.usage': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'embed.ai_chat.ai_chat_support.skills': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat_support.usage': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'llm-config.legacy.show': { paramsTuple?: []; params?: {} }
    'agent_configurations.show': { paramsTuple?: []; params?: {} }
    'agent-config.llm.show': { paramsTuple?: []; params?: {} }
    'agent-config.llm.tts-reference-audio': { paramsTuple?: []; params?: {} }
    'agent_skills.skills': { paramsTuple?: []; params?: {} }
    'agent_extensions.extensions': { paramsTuple?: []; params?: {} }
    'agent_mcp_configurations.mcp_servers': { paramsTuple?: []; params?: {} }
    'agent_mcp_configurations.mcp_configuration': { paramsTuple?: []; params?: {} }
    'knowledge_documents.index': { paramsTuple?: []; params?: {} }
    'ai_automations.index': { paramsTuple?: []; params?: {} }
    'ai_automation_runs.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.index': { paramsTuple?: []; params?: {} }
    'ai_workflows.tools': { paramsTuple?: []; params?: {} }
    'ai_workflows.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.versions': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.runs': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.index': { paramsTuple?: []; params?: {} }
    'ai_evaluation_runs.runs_index': { paramsTuple?: []; params?: {} }
    'ai_evaluation_runs.case_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluation_runs.show_run': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.index': { paramsTuple?: []; params?: {} }
    'data_sources.export_metadata': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  POST: {
    'auth.signup': { paramsTuple?: []; params?: {} }
    'auth.login': { paramsTuple?: []; params?: {} }
    'auth.github.exchange': { paramsTuple?: []; params?: {} }
    'auth.github.complete': { paramsTuple?: []; params?: {} }
    'auth.two_factor.verify': { paramsTuple?: []; params?: {} }
    'profile.github.unlink': { paramsTuple?: []; params?: {} }
    'profile.two_factor.generate': { paramsTuple?: []; params?: {} }
    'profile.two_factor.enable': { paramsTuple?: []; params?: {} }
    'profile.profile.disable_two_factor': { paramsTuple?: []; params?: {} }
    'profile.access_tokens.destroy': { paramsTuple?: []; params?: {} }
    'profile.github.link': { paramsTuple?: []; params?: {} }
    'api_keys.store': { paramsTuple?: []; params?: {} }
    'users.store': { paramsTuple?: []; params?: {} }
    'user_security.reset_password': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'roles.store': { paramsTuple?: []; params?: {} }
    'media_images.upload': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.bind': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_wecom': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_feishu': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_dingtalk': { paramsTuple?: []; params?: {} }
    'im_configurations.store': { paramsTuple?: []; params?: {} }
    'ai_chat.store': { paramsTuple?: []; params?: {} }
    'ai_chat_support.transcribe': { paramsTuple?: []; params?: {} }
    'ai_chat_support.speech': { paramsTuple?: []; params?: {} }
    'ai_chat_message_sending.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.stop_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat_messages.respond_extension_ui': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'requestId': ParamValue} }
    'ai_chat_confirmation.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat_confirmation.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat_confirmation.confirm_ai_agent_action_stream': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat_confirmation.cancel_ai_agent_action_stream': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'integrations.ai_chat.ai_chat.store': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat_support.transcribe': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat_support.speech': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat_message_sending.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.stop_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat_messages.respond_extension_ui': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'requestId': ParamValue} }
    'integrations.ai_chat.ai_chat_confirmation.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'integrations.ai_chat.ai_chat_confirmation.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'embed.ai_chat.ai_chat.store': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat_support.transcribe': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat_support.speech': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat_message_sending.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.stop_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat_messages.respond_extension_ui': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'requestId': ParamValue} }
    'embed.ai_chat.ai_chat_confirmation.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'embed.ai_chat.ai_chat_confirmation.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'llm-config.legacy.test': { paramsTuple?: []; params?: {} }
    'agent-config.llm.test': { paramsTuple?: []; params?: {} }
    'agent_extensions.install_extension': { paramsTuple?: []; params?: {} }
    'agent_skills.install_skills': { paramsTuple?: []; params?: {} }
    'agent_skills.install_skill_zip': { paramsTuple?: []; params?: {} }
    'agent_mcp_tools.discover_mcp_tools': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'knowledge_document_ingestion.metadata_preview': { paramsTuple?: []; params?: {} }
    'knowledge_document_ingestion.store': { paramsTuple?: []; params?: {} }
    'knowledge_document_ingestion.store_batch': { paramsTuple?: []; params?: {} }
    'knowledge_documents.reindex': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.preview': { paramsTuple?: []; params?: {} }
    'ai_automation_management.store': { paramsTuple?: []; params?: {} }
    'ai_automation_runs.run_now': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.store': { paramsTuple?: []; params?: {} }
    'ai_workflows.publish': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.rollback': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.run': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.resume_run': { paramsTuple: [ParamValue]; params: {'runId': ParamValue} }
    'ai_workflows.cancel_run': { paramsTuple: [ParamValue]; params: {'runId': ParamValue} }
    'ai_evaluations.import_conversation': { paramsTuple?: []; params?: {} }
    'ai_evaluations.store': { paramsTuple?: []; params?: {} }
    'ai_evaluation_runs.run': { paramsTuple?: []; params?: {} }
    'data_sources.store': { paramsTuple?: []; params?: {} }
    'data_sources.test': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.refresh_schema': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.import_metadata': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  PUT: {
    'profile.profile.change_password': { paramsTuple?: []; params?: {} }
    'api_keys.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'roles.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'im_configurations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'llm-config.legacy.update': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_configuration': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_mineru_configuration': { paramsTuple?: []; params?: {} }
    'agent-config.llm.update': { paramsTuple?: []; params?: {} }
    'agent-config.llm.update-tts': { paramsTuple?: []; params?: {} }
    'agent_skills.update_skill': { paramsTuple: [ParamValue]; params: {'code': ParamValue} }
    'agent_mcp_configurations.update_mcp_configuration': { paramsTuple?: []; params?: {} }
    'agent_mcp_configurations.update_mcp_server': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_mcp_tools.update_mcp_tool_execution_mode': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'knowledge_documents.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automation_management.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  DELETE: {
    'api_keys.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'user_security.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'roles.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_extensions.remove_extension': { paramsTuple?: []; params?: {} }
    'agent_skills.remove_skill': { paramsTuple: [ParamValue]; params: {'code': ParamValue} }
    'knowledge_documents.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automation_management.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_workflows.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'data_sources.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  PATCH: {
    'ai_chat.update_approval_mode': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automation_management.set_enabled': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}