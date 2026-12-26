// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readEnv } from './env'
import { seal, unseal } from './session'
import { call, env, fakeGitHub, ORIGIN } from './test-support'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function beginLogin() {
  const response = await call('/api/auth/login', { signedIn: false })
  const location = new URL(response.headers.get('Location') ?? '')
  const cookie = response.headers.getSetCookie()[0] ?? ''
  return { location, cookie, state: location.searchParams.get('state') ?? '' }
}

async function callback(query: string, cookie: string) {
  return call(`/api/auth/callback?${query}`, { signedIn: false, headers: { Cookie: cookie.split(';')[0] ?? '' } })
}

describe('sealed values', () => {
  const secret = env.SESSION_SECRET

  it('round-trips and rejects a changed, foreign or expired value', async () => {
    const sealed = await seal({ a: 1 }, 60, secret, 'session')
    expect(await unseal(sealed, secret, 'session')).toEqual({ a: 1 })
    expect(await unseal(sealed, secret, 'login')).toBeUndefined()
    expect(await unseal(sealed, 'y'.repeat(32), 'session')).toBeUndefined()
    expect(await unseal(`${sealed.slice(0, -2)}AA`, secret, 'session')).toBeUndefined()
    expect(await unseal('garbage', secret, 'session')).toBeUndefined()
    vi.useFakeTimers({ now: Date.now() + 61_000 })
    expect(await unseal(sealed, secret, 'session')).toBeUndefined()
  })
})

describe('login', () => {
  it('redirects to GitHub with state and PKCE, in a protected cookie', async () => {
    const { location, cookie, state } = await beginLogin()
    expect(location.origin + location.pathname).toBe('https://github.com/login/oauth/authorize')
    expect(location.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback`)
    expect(location.searchParams.get('code_challenge')).toBeTruthy()
    expect(state).toHaveLength(43)
    expect(cookie).toMatch(/^__Host-admin-login=.*Path=\/;.*HttpOnly; Secure; SameSite=Lax$/)
    expect(cookie).not.toContain(state)
  })

  it('creates a session for the owner', async () => {
    fakeGitHub()
    const { cookie, state } = await beginLogin()
    const response = await callback(`code=abc&state=${state}`, cookie)
    expect(response.headers.get('Location')).toBe('/admin')
    const session = response.headers.getSetCookie().find((value) => value.startsWith('__Host-admin=')) ?? ''
    expect(session).toMatch(/HttpOnly; Secure; SameSite=Strict$/)
    expect(session).not.toContain('user-token')

    const info = await call('/api/session', { signedIn: false, headers: { Cookie: session.split(';')[0] ?? '' } })
    expect(await info.json()).toEqual({ login: 'Alex350-coder', branch: 'main' })
  })

  it('rejects any other GitHub account, even with the same login name', async () => {
    fakeGitHub({ userId: 2 })
    const { cookie, state } = await beginLogin()
    const response = await callback(`code=abc&state=${state}`, cookie)
    expect(response.headers.get('Location')).toBe('/admin?error=account')
    expect(response.headers.getSetCookie().some((value) => value.startsWith('__Host-admin='))).toBe(false)
  })

  it('rejects a wrong state, a missing cookie and a refused code', async () => {
    fakeGitHub({ tokenResponse: { error: 'bad_verification_code' } })
    const { cookie, state } = await beginLogin()
    for (const response of [
      await callback('code=abc&state=other', cookie),
      await callback(`code=abc&state=${state}`, ''),
      await callback(`error=access_denied&state=${state}`, cookie),
      await callback(`code=abc&state=${state}`, cookie),
    ]) {
      expect(response.headers.get('Location')).toBe('/admin?error=login')
    }
  })

  it('logs out by clearing the cookie and revoking the token', async () => {
    const github = fakeGitHub()
    const response = await call('/api/auth/logout', { method: 'POST' })
    expect(response.headers.get('Set-Cookie')).toMatch(/^__Host-admin=; .*Max-Age=0/)
    expect(github.revoked).toEqual(['user-token'])
  })
})

describe('access control', () => {
  it.each([
    ['GET', '/api/session'],
    ['GET', '/api/projects'],
    ['POST', '/api/projects'],
    ['PUT', '/api/projects/demo'],
    ['GET', '/api/repos'],
    ['GET', '/api/repos/demo'],
  ])('%s %s needs a session', async (method, path) => {
    const response = await call(path, { method, signedIn: false, ...(method === 'GET' ? {} : { body: {} }) })
    expect(response.status).toBe(401)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    // A cross-site navigation arrives without the cookie and must not clear it.
    expect(response.headers.get('Set-Cookie')).toBeNull()
  })

  it.each(['https://evil.example', undefined])('rejects writes with Origin %s', async (origin) => {
    const response = await call('/api/projects', { method: 'POST', body: {}, headers: { Origin: origin ?? '' } })
    expect(response.status).toBe(403)
  })

  it('answers 404 for unknown routes and methods', async () => {
    expect((await call('/api/nope')).status).toBe(404)
    expect((await call('/api/projects/demo', { method: 'DELETE' })).status).toBe(404)
    expect((await call('/api/repos/%E0%A4%A')).status).toBe(404)
  })
})

describe('configuration', () => {
  it('names what is missing without showing values', async () => {
    const response = await call('/api/session', { env: { ...env, GITHUB_CLIENT_SECRET: '' } })
    expect(response.status).toBe(503)
    expect(await response.text()).toContain('GITHUB_CLIENT_SECRET')
  })

  it('requires a long session secret', () => {
    expect(() => readEnv({ ...env, SESSION_SECRET: 'short' })).toThrow(/32/)
  })
})
