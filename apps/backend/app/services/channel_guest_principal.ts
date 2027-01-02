import User from '#models/user'

export const AI_INTEGRATION_USER_EMAIL = 'ai-integration@internal.invalid'

export function isInternalUser(user: Pick<User, 'email'>) {
  return user.email === AI_INTEGRATION_USER_EMAIL
}

export async function getAiIntegrationUser() {
  const user = await User.findBy('email', AI_INTEGRATION_USER_EMAIL)
  if (!user) throw new Error('AI API 集成主体未初始化，请先执行数据库迁移')
  return user
}
