import { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, LogIn } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authErr) throw authErr;
    } catch (err) {
      setError(err.message || 'Invalid login ID or password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand-card" style={{ marginBottom: 24, justifyContent: 'center' }}>
          <img src="/logo.png" alt="Techno Dorbit" />
          <div className="brand-text">
            <span className="brand-name" style={{ fontSize: 17 }}>
              Techno Dorbit
            </span>
            <span className="brand-sub">Agency CRM Portal</span>
          </div>
        </div>

        <h2 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 700, textAlign: 'center' }}>
          Welcome Back
        </h2>
        <p style={{ margin: '0 0 20px', fontSize: 13.5, color: '#64748b', textAlign: 'center' }}>
          Sign in with your Techno Dorbit ID and password
        </p>

        {error && <div className="error-text">{error}</div>}

        <form onSubmit={handleLogin}>
          <div className="form-field">
            <label className="form-label">Login ID / Email</label>
            <div className="search-box">
              <Mail size={15} />
              <input
                className="input"
                style={{ width: '100%', paddingLeft: 34 }}
                type="email"
                required
                placeholder="admin@technodorbit.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="form-field" style={{ marginBottom: 20 }}>
            <label className="form-label">Password</label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Lock
                size={15}
                style={{ position: 'absolute', left: 11, color: '#64748b', pointerEvents: 'none' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 34, paddingRight: 38 }}
                type={showPass ? 'text' : 'password'}
                required
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                style={{
                  position: 'absolute',
                  right: 8,
                  background: 'none',
                  border: 'none',
                  color: '#64748b',
                  cursor: 'pointer',
                  padding: 4,
                  display: 'flex',
                }}
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 16px' }}
            disabled={loading}
          >
            <LogIn size={16} />
            {loading ? 'Signing in...' : 'Sign In to CRM'}
          </button>
        </form>
      </div>
    </div>
  );
}
