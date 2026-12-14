import { supabase } from './supabase'

/**
 * apiFetch — attaches the Supabase access token to every request.
 * Returns the parsed JSON on success.
 * On 402 upgrade_required, fires a CustomEvent 'upgrade_required' so
 * the App-level Upgrade modal can open. Callers can also catch this.
 */
export async function apiFetch(path, options = {}) {
  const {
    data: { session },
  } = await supabase.auth.getSession()

  const headers = { ...(options.headers || {}) }
  if (!headers['Content-Type'] && options.body && typeof options.body === 'string') {
    headers['Content-Type'] = 'application/json'
  }
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`
  }

  const res = await fetch(path, { ...options, headers })

  let data = null
  try {
    data = await res.json()
  } catch (_) {
    data = null
  }

  if (res.status === 402 && data?.error === 'upgrade_required') {
    window.dispatchEvent(new CustomEvent('upgrade_required', { detail: data }))
    const err = new Error(data.error)
    err.status = 402
    err.data = data
    throw err
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`)
    err.status = res.status
    err.data = data
    throw err
  }

  return data
}

export async function getAccessToken() {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  return session?.access_token ?? null
}
