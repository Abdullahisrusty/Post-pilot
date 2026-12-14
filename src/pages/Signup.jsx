import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useToast } from '../context/ToastContext';
import { Mail, Lock, Zap } from 'lucide-react';
import { FaGoogle } from 'react-icons/fa';
import '../pages/auth.css';

export default function Signup() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const { addToast } = useToast();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      setLoading(false);
      return;
    }

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailConfirm: false,
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      setLoading(false);
      return;
    }

    if (data.user) {
      setLoading(false);
      addToast('Account created! Please sign in.', 'success');
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center', marginBottom: 20 }}>
          <Zap size={24} style={{ color: 'var(--accent-primary)' }} />
          <span className="auth-title">Create account</span>
        </div>
        <p className="auth-subtitle">Sign up for PostPilot</p>

        <form onSubmit={handleSubmit} className="auth-form">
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
          <div className="auth-field">
            <label className="auth-label">Confirm password</label>
            <div style={{ position: 'relative' }}>
              <Lock size={16} style={{ position: 'absolute', left: 10, top: 28, color: 'var(--text-tertiary)' }} />
              <input
                type="password"
                className={`auth-input ${error && error.includes('confirm') ? 'auth-input-error' : ''}`}
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
          </div>

          {error && <div className="auth-error">{error}</div>}

          <button type="submit" className="auth-submit" disabled={loading}>
            Sign up
          </button>
        </form>

        <div className="auth-divider">
          <span>Or continue with</span>
        </div>

        <button
          type="button"
          className="auth-google"
          onClick={async () => {
            const { error: signInError } = await supabase.auth.signInWithOAuth({
              provider: 'google',
              options: { redirectTo: `${window.location.origin}/app` },
            });
            if (signInError) {
              addToast('Google login failed: ' + signInError.message, 'danger');
            }
          }}
        >
          <FaGoogle size={20} />
          Continue with Google
        </button>

        <p className="auth-alt">
          Already have an account? <span className="auth-link" onClick={() => navigate('/login')}>Sign in</span>
        </p>
      </div>
    </div>
  );
}
