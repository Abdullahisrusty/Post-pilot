import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Mail, Zap } from 'lucide-react';
import '../pages/auth.css';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });

    if (resetError) {
      setError(resetError.message);
      setLoading(false);
      return;
    }

    setSent(true);
    setLoading(false);
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center', marginBottom: 20 }}>
          <Zap size={24} style={{ color: 'var(--accent-primary)' }} />
          <span className="auth-title">Forgot password</span>
        </div>
        <p className="auth-subtitle">Enter your email to receive a reset link</p>

        {sent ? (
          <div className="auth-error-summary" style={{ background: 'var(--color-success-bg)', color: 'var(--color-success)' }}>
            Check your email for a password reset link.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="auth-form">
            <div className="auth-field">
              <label className="auth-label">Email</label>
              <div style={{ position: 'relative' }}>
                <Mail size={16} style={{ position: 'absolute', left: 10, top: 28, color: 'var(--text-tertiary)' }} />
                <input
                  type="email"
                  className={`auth-input ${error ? 'auth-input-error' : ''}`}
                  placeholder="you@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {error && <div className="auth-error">{error}</div>}
            </div>
            <button type="submit" className="auth-submit" disabled={loading}>
              Send reset link
            </button>
          </form>
        )}

        <p className="auth-alt">
          Remember your password? <span className="auth-link" onClick={() => navigate('/login')}>Sign in</span>
        </p>
      </div>
    </div>
  );
}
