import { apiRequest } from '@/lib/api'
import type { ApiEnvelope } from '@/lib/api-types'
import { readItem } from '@/lib/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@/lib/tuyau'

export interface ApiUser {
  id: number
  fullName: string | null
  email: string
  createdAt: string
  updatedAt: string
  initials: string
  twoFactorEnabled?: boolean
  passwordChangedAt?: string | null
  roles: Array<{ id: number; code: string; name: string }>
  permissions: string[]
  githubLinked?: boolean
  channelIdentities?: Array<{
    channel: 'wecom' | 'feishu' | 'dingtalk'
    boundAt: string
  }>
}

interface AuthResponse {
  user: ApiUser
  token: string
  requiresPasswordChange?: boolean
}

interface LoginChallengeResponse {
  requiresTwoFactor: true
  tempToken: string
  requiresPasswordChange?: boolean
}

export type LoginResult =
  | { kind: 'success'; user: ApiUser; token: string; requiresPasswordChange?: boolean }
  | { kind: 'two_factor'; tempToken: string; requiresPasswordChange?: boolean }

function toLoginResult(data: AuthResponse | LoginChallengeResponse): LoginResult {
  if ('requiresTwoFactor' in data && data.requiresTwoFactor) {
    return {
      kind: 'two_factor',
      tempToken: data.tempToken,
      requiresPasswordChange: data.requiresPasswordChange,
    }
  }

  const authData = data as AuthResponse
  return {
    kind: 'success',
    user: authData.user,
    token: authData.token,
    requiresPasswordChange: authData.requiresPasswordChange,
  }
}

export async function login(
  email: string,
  password: string,
  turnstileToken?: string
): Promise<LoginResult> {
  const response = await unwrapTuyau(
    tuyau.api.auth.login({
      body: { email, password, ...(turnstileToken ? { turnstileToken } : {}) },
    })
  )

  return toLoginResult(
    readItem(response as unknown as ApiEnvelope<AuthResponse | LoginChallengeResponse>)
  )
}

export async function exchangeGithubLogin(code?: string): Promise<LoginResult> {
  const response = await apiRequest<ApiEnvelope<AuthResponse | LoginChallengeResponse>>(
    tuyau.urlFor('auth.github.exchange'),
    {
      method: 'POST',
      body: JSON.stringify(code ? { code } : {}),
    }
  )
  return toLoginResult(readItem(response))
}

export async function completeGithubLogin(
  code: string | undefined,
  email: string,
  password: string,
  turnstileToken?: string
): Promise<LoginResult> {
  const response = await unwrapTuyau(
    tuyau.api.auth.github.complete({
      body: {
        code: code ?? '',
        email,
        password,
        ...(turnstileToken ? { turnstileToken } : {}),
      },
    })
  )
  return toLoginResult(
    readItem(response as unknown as ApiEnvelope<AuthResponse | LoginChallengeResponse>)
  )
}

export async function beginGithubLink(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.profile.github.link({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as ApiEnvelope<{ url: string }>).url
}

export async function unlinkGithub(token: string | null, password: string) {
  const response = await unwrapTuyau(
    tuyau.api.profile.github.unlink({
      body: { password },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<ApiUser>)
}

export async function verify2fa(tempToken: string, code: string) {
  const response = await unwrapTuyau(
    tuyau.api.auth.twoFactor.verify({
      body: { tempToken, code },
    })
  )
  return readItem(response as unknown as ApiEnvelope<AuthResponse>)
}

export async function fetchProfile(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.profile.profile.show({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as ApiEnvelope<ApiUser>)
}

export async function changePassword(
  token: string | null,
  currentPassword: string,
  password: string
) {
  const response = await unwrapTuyau(
    tuyau.api.profile.profile.changePassword({
      body: {
        currentPassword,
        password,
        passwordConfirmation: password,
      },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<ApiUser>)
}

export async function logout(token: string | null) {
  if (!token) {
    return
  }

  await unwrapTuyau(
    tuyau.api.profile.accessTokens.destroy({ headers: tuyauAuthHeaders(token) })
  ).catch(() => null)
}

export async function generate2fa(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.profile.twoFactor.generate({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as ApiEnvelope<{ secret: string; qrCode: string }>)
}

export async function enable2fa(token: string | null, secret: string, otp: string) {
  const response = await unwrapTuyau(
    tuyau.api.profile.twoFactor.enable({
      body: { secret, token: otp },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<{ user: ApiUser; recoveryCodes: string[] }>)
}

export async function disable2fa(token: string | null, password: string) {
  const response = await unwrapTuyau(
    tuyau.api.profile.profile.disableTwoFactor({
      body: { password },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<ApiUser>)
}

export async function bindChannelIdentity(token: string | null, code: string) {
  const response = await unwrapTuyau(
    tuyau.api.profile.channelIdentities.bind({
      body: { code },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(
    response as unknown as ApiEnvelope<{
      bound: boolean
      channel: 'wecom' | 'feishu' | 'dingtalk'
      externalTenantId: string
      externalUserId: string
    }>
  )
}

export async function unbindWecomChannelIdentity(token: string | null, password: string) {
  const response = await apiRequest<ApiEnvelope<{ unbound: boolean; channel: 'wecom' }>>(
    tuyau.urlFor('profile.channel_identities.unbind_wecom'),
    {
      method: 'POST',
      token,
      body: JSON.stringify({ password }),
    }
  )
  return readItem(response)
}

export async function unbindFeishuChannelIdentity(token: string | null, password: string) {
  const response = await apiRequest<ApiEnvelope<{ unbound: boolean; channel: 'feishu' }>>(
    tuyau.urlFor('profile.channel_identities.unbind_feishu'),
    {
      method: 'POST',
      token,
      body: JSON.stringify({ password }),
    }
  )
  return readItem(response)
}

export async function unbindDingtalkChannelIdentity(token: string | null, password: string) {
  const response = await apiRequest<ApiEnvelope<{ unbound: boolean; channel: 'dingtalk' }>>(
    tuyau.urlFor('profile.channel_identities.unbind_dingtalk'),
    {
      method: 'POST',
      token,
      body: JSON.stringify({ password }),
    }
  )
  return readItem(response)
}
