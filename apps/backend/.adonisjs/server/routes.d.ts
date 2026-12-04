import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'health.show': { paramsTuple?: []; params?: {} }
    'health.ready': { paramsTuple?: []; params?: {} }
    'openapi.html': { paramsTuple?: []; params?: {} }
    'openapi.json': { paramsTuple?: []; params?: {} }
    'openapi.yaml': { paramsTuple?: []; params?: {} }
    'auth.signup': { paramsTuple?: []; params?: {} }
    'auth.login': { paramsTuple?: []; params?: {} }
    'auth.github.redirect': { paramsTuple?: []; params?: {} }
    'auth.github.callback': { paramsTuple?: []; params?: {} }
    'auth.github.exchange': { paramsTuple?: []; params?: {} }
    'auth.github.complete': { paramsTuple?: []; params?: {} }
    'auth.2fa.verify': { paramsTuple?: []; params?: {} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'profile.profile.change_password': { paramsTuple?: []; params?: {} }
    'profile.github.unlink': { paramsTuple?: []; params?: {} }
    'profile.2fa.generate': { paramsTuple?: []; params?: {} }
    'profile.2fa.enable': { paramsTuple?: []; params?: {} }
    'profile.profile.disable_two_factor': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.bind': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_wecom': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_feishu': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_dingtalk': { paramsTuple?: []; params?: {} }
    'profile.access_tokens.destroy': { paramsTuple?: []; params?: {} }
    'profile.github.link': { paramsTuple?: []; params?: {} }
    'dashboard.overview': { paramsTuple?: []; params?: {} }
    'api_keys.index': { paramsTuple?: []; params?: {} }
    'api_keys.store': { paramsTuple?: []; params?: {} }
    'api_keys.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'api_keys.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.index': { paramsTuple?: []; params?: {} }
    'ai_evaluations.runs_index': { paramsTuple?: []; params?: {} }
    'ai_evaluations.case_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.show_run': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.import_conversation': { paramsTuple?: []; params?: {} }
    'ai_evaluations.store': { paramsTuple?: []; params?: {} }
    'ai_evaluations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.run': { paramsTuple?: []; params?: {} }
    'ai_automations.index': { paramsTuple?: []; params?: {} }
    'ai_automations.preview': { paramsTuple?: []; params?: {} }
    'ai_automations.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.store': { paramsTuple?: []; params?: {} }
    'ai_automations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.set_enabled': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.run_now': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'llm-config.legacy.show': { paramsTuple?: []; params?: {} }
    'llm-config.legacy.update': { paramsTuple?: []; params?: {} }
    'llm-config.legacy.test': { paramsTuple?: []; params?: {} }
    'agent_configurations.show': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_configuration': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_mineru_configuration': { paramsTuple?: []; params?: {} }
    'agent-config.llm.show': { paramsTuple?: []; params?: {} }
    'agent-config.llm.update': { paramsTuple?: []; params?: {} }
    'agent-config.llm.test': { paramsTuple?: []; params?: {} }
    'agent_configurations.skills': { paramsTuple?: []; params?: {} }
    'agent_configurations.extensions': { paramsTuple?: []; params?: {} }
    'agent_configurations.install_extension': { paramsTuple?: []; params?: {} }
    'agent_configurations.remove_extension': { paramsTuple?: []; params?: {} }
    'agent_configurations.install_skills': { paramsTuple?: []; params?: {} }
    'agent_configurations.install_skill_zip': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_skill': { paramsTuple: [ParamValue]; params: {'code': ParamValue} }
    'agent_configurations.remove_skill': { paramsTuple: [ParamValue]; params: {'code': ParamValue} }
    'agent_configurations.mcp_servers': { paramsTuple?: []; params?: {} }
    'agent_configurations.mcp_configuration': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_mcp_configuration': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_mcp_server': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_configurations.update_mcp_tool_execution_mode': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_configurations.discover_mcp_tools': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'im_configurations.index': { paramsTuple?: []; params?: {} }
    'im_configurations.store': { paramsTuple?: []; params?: {} }
    'im_configurations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'knowledge_documents.index': { paramsTuple?: []; params?: {} }
    'knowledge_documents.metadata_preview': { paramsTuple?: []; params?: {} }
    'knowledge_documents.store': { paramsTuple?: []; params?: {} }
    'knowledge_documents.store_batch': { paramsTuple?: []; params?: {} }
    'knowledge_documents.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'knowledge_documents.reindex': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'knowledge_documents.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'system_status.show': { paramsTuple?: []; params?: {} }
    'system_status.ai_overview': { paramsTuple?: []; params?: {} }
    'backend_logs.live': { paramsTuple?: []; params?: {} }
    'users.index': { paramsTuple?: []; params?: {} }
    'users.store': { paramsTuple?: []; params?: {} }
    'users.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.reset_password': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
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
    'ai_chat.skills': { paramsTuple?: []; params?: {} }
    'ai_chat.index': { paramsTuple?: []; params?: {} }
    'ai_chat.usage': { paramsTuple?: []; params?: {} }
    'ai_chat.store': { paramsTuple?: []; params?: {} }
    'ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.transcribe': { paramsTuple?: []; params?: {} }
    'ai_chat.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'ai_chat.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat.confirm_ai_agent_action_stream': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat.cancel_ai_agent_action_stream': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.skills': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.usage': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.store': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.transcribe': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'integrations.ai_chat.ai_chat.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'integrations.ai_chat.ai_chat.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'integrations.ai_chat.ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.skills': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.usage': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.store': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.transcribe': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'embed.ai_chat.ai_chat.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'embed.ai_chat.ai_chat.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'embed.ai_chat.ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  GET: {
    'health.show': { paramsTuple?: []; params?: {} }
    'health.ready': { paramsTuple?: []; params?: {} }
    'openapi.html': { paramsTuple?: []; params?: {} }
    'openapi.json': { paramsTuple?: []; params?: {} }
    'openapi.yaml': { paramsTuple?: []; params?: {} }
    'auth.github.redirect': { paramsTuple?: []; params?: {} }
    'auth.github.callback': { paramsTuple?: []; params?: {} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'dashboard.overview': { paramsTuple?: []; params?: {} }
    'api_keys.index': { paramsTuple?: []; params?: {} }
    'ai_evaluations.index': { paramsTuple?: []; params?: {} }
    'ai_evaluations.runs_index': { paramsTuple?: []; params?: {} }
    'ai_evaluations.case_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.show_run': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.index': { paramsTuple?: []; params?: {} }
    'ai_automations.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'llm-config.legacy.show': { paramsTuple?: []; params?: {} }
    'agent_configurations.show': { paramsTuple?: []; params?: {} }
    'agent-config.llm.show': { paramsTuple?: []; params?: {} }
    'agent_configurations.skills': { paramsTuple?: []; params?: {} }
    'agent_configurations.extensions': { paramsTuple?: []; params?: {} }
    'agent_configurations.mcp_servers': { paramsTuple?: []; params?: {} }
    'agent_configurations.mcp_configuration': { paramsTuple?: []; params?: {} }
    'im_configurations.index': { paramsTuple?: []; params?: {} }
    'knowledge_documents.index': { paramsTuple?: []; params?: {} }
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
    'ai_chat.skills': { paramsTuple?: []; params?: {} }
    'ai_chat.index': { paramsTuple?: []; params?: {} }
    'ai_chat.usage': { paramsTuple?: []; params?: {} }
    'ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'integrations.ai_chat.ai_chat.skills': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.usage': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'embed.ai_chat.ai_chat.skills': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.usage': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
  }
  HEAD: {
    'health.show': { paramsTuple?: []; params?: {} }
    'health.ready': { paramsTuple?: []; params?: {} }
    'openapi.html': { paramsTuple?: []; params?: {} }
    'openapi.json': { paramsTuple?: []; params?: {} }
    'openapi.yaml': { paramsTuple?: []; params?: {} }
    'auth.github.redirect': { paramsTuple?: []; params?: {} }
    'auth.github.callback': { paramsTuple?: []; params?: {} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'dashboard.overview': { paramsTuple?: []; params?: {} }
    'api_keys.index': { paramsTuple?: []; params?: {} }
    'ai_evaluations.index': { paramsTuple?: []; params?: {} }
    'ai_evaluations.runs_index': { paramsTuple?: []; params?: {} }
    'ai_evaluations.case_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.show_run': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.index': { paramsTuple?: []; params?: {} }
    'ai_automations.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'llm-config.legacy.show': { paramsTuple?: []; params?: {} }
    'agent_configurations.show': { paramsTuple?: []; params?: {} }
    'agent-config.llm.show': { paramsTuple?: []; params?: {} }
    'agent_configurations.skills': { paramsTuple?: []; params?: {} }
    'agent_configurations.extensions': { paramsTuple?: []; params?: {} }
    'agent_configurations.mcp_servers': { paramsTuple?: []; params?: {} }
    'agent_configurations.mcp_configuration': { paramsTuple?: []; params?: {} }
    'im_configurations.index': { paramsTuple?: []; params?: {} }
    'knowledge_documents.index': { paramsTuple?: []; params?: {} }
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
    'ai_chat.skills': { paramsTuple?: []; params?: {} }
    'ai_chat.index': { paramsTuple?: []; params?: {} }
    'ai_chat.usage': { paramsTuple?: []; params?: {} }
    'ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'integrations.ai_chat.ai_chat.skills': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.usage': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
    'embed.ai_chat.ai_chat.skills': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.index': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.usage': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.show_message_image': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'messageId': ParamValue} }
  }
  POST: {
    'auth.signup': { paramsTuple?: []; params?: {} }
    'auth.login': { paramsTuple?: []; params?: {} }
    'auth.github.exchange': { paramsTuple?: []; params?: {} }
    'auth.github.complete': { paramsTuple?: []; params?: {} }
    'auth.2fa.verify': { paramsTuple?: []; params?: {} }
    'profile.github.unlink': { paramsTuple?: []; params?: {} }
    'profile.2fa.generate': { paramsTuple?: []; params?: {} }
    'profile.2fa.enable': { paramsTuple?: []; params?: {} }
    'profile.profile.disable_two_factor': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.bind': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_wecom': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_feishu': { paramsTuple?: []; params?: {} }
    'profile.channel_identities.unbind_dingtalk': { paramsTuple?: []; params?: {} }
    'profile.access_tokens.destroy': { paramsTuple?: []; params?: {} }
    'profile.github.link': { paramsTuple?: []; params?: {} }
    'api_keys.store': { paramsTuple?: []; params?: {} }
    'ai_evaluations.import_conversation': { paramsTuple?: []; params?: {} }
    'ai_evaluations.store': { paramsTuple?: []; params?: {} }
    'ai_evaluations.run': { paramsTuple?: []; params?: {} }
    'ai_automations.preview': { paramsTuple?: []; params?: {} }
    'ai_automations.store': { paramsTuple?: []; params?: {} }
    'ai_automations.run_now': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'llm-config.legacy.test': { paramsTuple?: []; params?: {} }
    'agent-config.llm.test': { paramsTuple?: []; params?: {} }
    'agent_configurations.install_extension': { paramsTuple?: []; params?: {} }
    'agent_configurations.install_skills': { paramsTuple?: []; params?: {} }
    'agent_configurations.install_skill_zip': { paramsTuple?: []; params?: {} }
    'agent_configurations.discover_mcp_tools': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'im_configurations.store': { paramsTuple?: []; params?: {} }
    'knowledge_documents.metadata_preview': { paramsTuple?: []; params?: {} }
    'knowledge_documents.store': { paramsTuple?: []; params?: {} }
    'knowledge_documents.store_batch': { paramsTuple?: []; params?: {} }
    'knowledge_documents.reindex': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.store': { paramsTuple?: []; params?: {} }
    'users.reset_password': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'roles.store': { paramsTuple?: []; params?: {} }
    'media_images.upload': { paramsTuple?: []; params?: {} }
    'ai_chat.store': { paramsTuple?: []; params?: {} }
    'ai_chat.transcribe': { paramsTuple?: []; params?: {} }
    'ai_chat.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat.confirm_ai_agent_action_stream': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'ai_chat.cancel_ai_agent_action_stream': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'integrations.ai_chat.ai_chat.store': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.transcribe': { paramsTuple?: []; params?: {} }
    'integrations.ai_chat.ai_chat.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'integrations.ai_chat.ai_chat.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'embed.ai_chat.ai_chat.store': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.transcribe': { paramsTuple?: []; params?: {} }
    'embed.ai_chat.ai_chat.send_message': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.steer': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.follow_up': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.confirm_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
    'embed.ai_chat.ai_chat.cancel_ai_agent_action': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'confirmationId': ParamValue} }
  }
  PUT: {
    'profile.profile.change_password': { paramsTuple?: []; params?: {} }
    'api_keys.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'llm-config.legacy.update': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_configuration': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_mineru_configuration': { paramsTuple?: []; params?: {} }
    'agent-config.llm.update': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_skill': { paramsTuple: [ParamValue]; params: {'code': ParamValue} }
    'agent_configurations.update_mcp_configuration': { paramsTuple?: []; params?: {} }
    'agent_configurations.update_mcp_server': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_configurations.update_mcp_tool_execution_mode': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'im_configurations.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'knowledge_documents.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'roles.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  DELETE: {
    'api_keys.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_evaluations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_automations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent_configurations.remove_extension': { paramsTuple?: []; params?: {} }
    'agent_configurations.remove_skill': { paramsTuple: [ParamValue]; params: {'code': ParamValue} }
    'knowledge_documents.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'roles.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'integrations.ai_chat.ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'embed.ai_chat.ai_chat.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  PATCH: {
    'ai_automations.set_enabled': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}