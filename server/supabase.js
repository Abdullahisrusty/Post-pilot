import { createClient } from '@supabase/supabase-js';

// Server-side Supabase client using the service role key (bypasses RLS).
// Only for server code — never expose to client.
export const supabaseServer = createClient(
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Auth middleware: verifies the Supabase JWT and attaches req.user.
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization header' });
  }

  const { data, error } = await supabaseServer.auth.getUser(token);
  if (error || !data.user) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  req.user = data.user;
  req.userId = data.user.id;
  next();
}
