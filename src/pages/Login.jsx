import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useToast } from '../context/ToastContext';
import { Mail, Lock, Zap } from 'lucide-react';
import { FaGoogle } from 'react-icons/fa';
import '../pages/auth.css';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const { addToast } = useToast();

  const handleEmailLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      setError(signInError.message);
      setLoading(false);
      return;
    }

    setLoading(false);
    addToast('Welcome back!', 'success');
    navigate('/app', { replace: true });
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);

    const { error: signInError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/app`,
      },
    });

    if (signInError) {
      setError(signInError.message);
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center', marginBottom: 20 }}>
          <Zap size={24} style={{ color: 'var(--accent-primary)' }} />
          <span className="auth-title">Welcome back</span>
        </div>
        <p className="auth-subtitle">Sign in to your PostPilot account</p>

        <form onSubmit={handleEmailLogin} className="auth-form">
          <div className="auth-field">
            <label className="auth-label">Email</label>
            <div style={{ position: 'relative' }}>
              <Mail size={16} style={{ position: 'absolute', left: 10, top: 28, color: 'var(--text-tertiary)' }} />
              <input
                type="email"
                className={`auth-input ${error && error.includes('email') ? 'auth-input-error' : ''}`}
                placeholder="you@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>
          <div className="auth-field">
            <label className="auth-label">Password</label>
            <div style={{ position: 'relative' }}>
              <Lock size={16} style={{ position: 'absolute', left: 10, top: 28, color: 'var(--text-tertiary)' }} />
              <input
                type="password"
                className={`auth-input ${error && error.includes('password') ? 'auth-input-error' : ''}`}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          {error && <div className="auth-error">{error}</div>}

          <button type="submit" className="auth-submit" disabled={loading}>
            Sign in
          </button>
        </form>

        <div className="auth-divider">
          <span>Or continue with</span>
        </div>

        <button
          type="button"
          className="auth-google"
          onClick={handleGoogleLogin}
          disabled={loading}
        >
          <FaGoogle size={20} />
          Continue with Google
        </button>

        <p className="auth-alt">
          Don't have an account? <span className="auth-link" onClick={() => navigate('/signup')}>Sign up</span>
        </p>
      </div>
    </div>
  );
}
