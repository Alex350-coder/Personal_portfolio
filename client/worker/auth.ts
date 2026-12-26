import { isRecord } from '@/data/stored-project'

import type { Env } from './env'
import { cookie, HttpError, readCookie, redirect } from './http'
import { challengeFor, randomToken, seal, unseal } from './session'

const SESSION_COOKIE = '__Host-admin'
const LOGIN_COOKIE = '__Host-admin-login'
const LOGIN_MAX_AGE = 10 * 60
/** GitHub App user tokens last 8 hours; the refresh token is discarded, so you sign in again after that. */
const SESSION_MAX_AGE = 8 * 60 * 60

export interface Session {
  token: string
  login: string
}

const callbackUrl = (request: Request) => `${new URL(request.url).origin}/api/auth/callback`

export const clearedSession = () => cookie(SESSION_COOKIE, '', 0, 'Strict')

/** False on cross-site navigations (SameSite=Strict): those must not be able to sign the owner out. */
export const hasSessionCookie = (request: Request) => readCookie(request, SESSION_COOKIE) !== undefined

export async function startLogin(request: Request, env: Env): Promise<Response> {
  const state = randomToken()
  const verifier = randomToken()
  const url = new URL('https://github.com/login/oauth/authorize')
  url.search = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: callbackUrl(request),
    state,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: 'S256',
    allow_signup: 'false',
  }).toString()
  // Lax, not Strict: this cookie has to come back when GitHub redirects here.
  const sealed = await seal({ state, verifier }, LOGIN_MAX_AGE, env.SESSION_SECRET, 'login')
  return redirect(url.toString(), [cookie(LOGIN_COOKIE, sealed, LOGIN_MAX_AGE, 'Lax')])
}

async function exchangeCode(code: string, verifier: string, request: Request, env: Env): Promise<{ token: string; maxAge: number }> {
  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: callbackUrl(request),
      code_verifier: verifier,
    }),
  })
  const body: unknown = response.ok ? await response.json() : undefined
  // GitHub answers 200 with { error } when the code or the secret is wrong.
  if (!isRecord(body) || typeof body.access_token !== 'string') {
    console.error('GitHub token exchange failed', response.status, isRecord(body) ? body.error : '')
    throw new HttpError('github', 'GitHub no aceptó el inicio de sesión')
  }
  const expiresIn = typeof body.expires_in === 'number' ? body.expires_in : SESSION_MAX_AGE
  return { token: body.access_token, maxAge: Math.min(expiresIn, SESSION_MAX_AGE) }
}

async function fetchUser(token: string): Promise<{ id: string; login: string }> {
  const response = await fetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'portfolio-admin' },
  })
  const body: unknown = response.ok ? await response.json() : undefined
  if (!isRecord(body) || typeof body.id !== 'number' || typeof body.login !== 'string') {
    throw new HttpError('github', 'GitHub no devolvió el usuario')
  }
  return { id: String(body.id), login: body.login }
}

/** Sends the result back to /admin; the page shows a message for `?error=`. */
export async function finishLogin(request: Request, env: Env): Promise<Response> {
  const clearLogin = cookie(LOGIN_COOKIE, '', 0, 'Lax')
  const fail = (reason: 'login' | 'account') => redirect(`/admin?error=${reason}`, [clearLogin])

  const params = new URL(request.url).searchParams
  const code = params.get('code')
  const saved = await unseal(readCookie(request, LOGIN_COOKIE), env.SESSION_SECRET, 'login')
  if (!code || !saved || typeof saved.verifier !== 'string' || saved.state !== params.get('state')) return fail('login')

  try {
    const { token, maxAge } = await exchangeCode(code, saved.verifier, request, env)
    const user = await fetchUser(token)
    if (user.id !== env.GITHUB_OWNER_ID) return fail('account')
    const session = await seal({ token, login: user.login }, maxAge, env.SESSION_SECRET, 'session')
    return redirect('/admin', [clearLogin, cookie(SESSION_COOKIE, session, maxAge, 'Strict')])
  } catch (error) {
    if (error instanceof HttpError) return fail('login')
    throw error
  }
}

/** Ends the session here and in GitHub, so a copied cookie stops working too. */
export async function endSession(request: Request, env: Env): Promise<void> {
  const data = await unseal(readCookie(request, SESSION_COOKIE), env.SESSION_SECRET, 'session')
  if (typeof data?.token !== 'string') return
  const response = await fetch(`https://api.github.com/applications/${env.GITHUB_CLIENT_ID}/token`, {
    method: 'DELETE',
    headers: {
      Authorization: `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'portfolio-admin',
    },
    body: JSON.stringify({ access_token: data.token }),
  })
  // 404/422: the token had already expired. The browser session ends in any case.
  if (!response.ok) console.error('GitHub token revocation failed', response.status)
}

export async function requireSession(request: Request, env: Env): Promise<Session> {
  const data = await unseal(readCookie(request, SESSION_COOKIE), env.SESSION_SECRET, 'session')
  if (typeof data?.token !== 'string' || typeof data.login !== 'string') {
    throw new HttpError('unauthorized', 'Inicia sesión para continuar')
  }
  return { token: data.token, login: data.login }
}
