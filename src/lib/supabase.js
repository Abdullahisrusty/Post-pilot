import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Supabase env vars not set. Auth will not work.')
}

export const supabase = createClient(supabaseUrl || '', supabaseAnonKey || '')

// Helper to get the current user from a Supabase JWT token
export async function getUserFromToken(token) {
  const { data, error } = await supabase.auth.getUser(token)
  if (error) return { user: null, error }
  return { user: data.user, error: null }
}