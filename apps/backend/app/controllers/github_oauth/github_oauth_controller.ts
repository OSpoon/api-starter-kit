import { randomBytes, timingSafeEqual } from 'node:crypto'

import type { HttpContext } from '@adonisjs/core/http'
import { ApiOperation, ApiQuery, ApiResponse, ApiSecurity } from '@foadonis/openapi/decorators'

import { githubOauthSchemas } from '#controllers/github_oauth/schemas'
import {
  consumeGithubLinkState,
  createGithubLinkState,
  createGithubLoginChallenge,
  createGithubLoginExchange,
  fetchGithubIdentity,
  findOrLinkGithubUser,
  githubAuthorizationUrl,
  githubFrontendLoginUrl,
  githubOAuthErrors,
  githubOAuthIsConfigured,
  linkGithubIdentity,
} from '#services/github_oauth'

import { dataEnvelope } from '../../openapi/response_schemas.js'

const SESSION_STATE_KEY = 'github_oauth_state'
const SESSION_LOGIN_CHALLENGE_KEY = 'github_login_challenge'
const SESSION_LOGIN_EXCHANGE_KEY = 'github_login_exchange'

function validState(expected: string | undefined, received: string | undefined) {
  if (!expected || !received || expected.length !== received.length) {
    return false
  }
  return timingSafeEqual(Buffer.from(expected), Buffer.from(received))
}

export default class GithubOauthController {
  @ApiOperation({ summary: '发起 GitHub 授权登录' })
  @ApiResponse({
    status: 302,
    description: '重定向至 GitHub 授权页',
    mediaType: 'text/html',
    schema: githubOauthSchemas.redirect,
  })
  async redirect({ response, session }: HttpContext) {
    if (!githubOAuthIsConfigured()) {
      throw githubOAuthErrors.notConfigured
    }

    const state = randomBytes(32).toString('base64url')
    session.put(SESSION_STATE_KEY, state)
    return response.redirect(githubAuthorizationUrl(state))
  }

  @ApiOperation({
    summary: '处理 GitHub OAuth 回调',
    description: '验证 OAuth state 并完成登录或账号绑定，然后重定向到前端回调页。',
  })
  @ApiQuery({ name: 'code', required: true, schema: { type: 'string', minLength: 1 } })
  @ApiQuery({ name: 'state', required: true, schema: { type: 'string', minLength: 1 } })
  @ApiResponse({
    status: 302,
    description: '重定向至前端登录或账号绑定结果页',
    mediaType: 'text/html',
    schema: githubOauthSchemas.callback,
  })
  async callback({ request, response, session }: HttpContext) {
    if (!githubOAuthIsConfigured()) {
      throw githubOAuthErrors.notConfigured
    }

    const state = session.get(SESSION_STATE_KEY) as string | undefined
    session.forget(SESSION_STATE_KEY)

    try {
      const callbackState = request.input('state')
      const code = request.input('code')
      if (typeof code !== 'string' || !code) {
        throw githubOAuthErrors.authorizationFailed
      }

      const isLinkFlow = typeof callbackState === 'string' && callbackState.startsWith('link_')
      if (!isLinkFlow && !validState(state, callbackState)) {
        throw githubOAuthErrors.invalidState
      }
      const identity = await fetchGithubIdentity(code)
      if (isLinkFlow) {
        const user = await consumeGithubLinkState(callbackState as string)
        await linkGithubIdentity(user, identity)
        return response.redirect(
          githubFrontendLoginUrl(process.env.GITHUB_OAUTH_FRONTEND_URL!, { github_linked: '1' })
        )
      }
      let user
      try {
        user = await findOrLinkGithubUser(identity)
      } catch (error) {
        if (
          typeof error === 'object' &&
          error &&
          'code' in error &&
          error.code === githubOAuthErrors.accountNotLinked.code
        ) {
          const challenge = await createGithubLoginChallenge(identity)
          session.put(SESSION_LOGIN_CHALLENGE_KEY, challenge)
          return response.redirect(
            githubFrontendLoginUrl(process.env.GITHUB_OAUTH_FRONTEND_URL!, {
              github_pending: '1',
            })
          )
        }
        throw error
      }
      const exchangeCode = await createGithubLoginExchange(user.id)
      session.put(SESSION_LOGIN_EXCHANGE_KEY, exchangeCode)
      return response.redirect(
        githubFrontendLoginUrl(process.env.GITHUB_OAUTH_FRONTEND_URL!, {
          github_exchange: '1',
        })
      )
    } catch (error) {
      const code =
        typeof error === 'object' && error && 'code' in error
          ? String(error.code)
          : 'E_GITHUB_OAUTH_AUTHORIZATION_FAILED'
      return response.redirect(
        githubFrontendLoginUrl(process.env.GITHUB_OAUTH_FRONTEND_URL!, { github_error: code })
      )
    }
  }

  @ApiOperation({ summary: '发起 GitHub 账号绑定' })
  @ApiSecurity('bearerAuth')
  @ApiResponse({
    status: 200,
    description: 'GitHub 授权地址',
    schema: dataEnvelope(githubOauthSchemas.beginLink),
  })
  async beginLink({ auth, response }: HttpContext) {
    if (!githubOAuthIsConfigured()) throw githubOAuthErrors.notConfigured
    const state = await createGithubLinkState(auth.getUserOrFail().id)
    return response.ok({ data: { url: githubAuthorizationUrl(state) } })
  }
}
