import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import AuthIllustration from 'components/AuthIllustration';
import AlertMessage from 'components/AlertMessage';
import { useAuth } from '../auth';

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const signupSuccess = new URLSearchParams(window.location.search).get('signupSuccess');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!email || !password) {
      setError('Please enter your email and password');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await login({ email, password });
      // Return the user to whatever they were trying to reach before the session
      // expired, instead of always dumping them on the customer list.
      navigate(location.state?.from || '/dashboard/customers', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign in');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="row mt-5">
      <AuthIllustration />
      <div className="col-sm-4">
        {signupSuccess ? <AlertMessage category="success" message="Account created. Please sign in." /> : null}

        <div className="login-form">
          <h1 className="h5 text-center fw-bold">Sign in to your account</h1>

          <form className="mt-4" onSubmit={handleSubmit} noValidate>
            {error ? <AlertMessage category="danger" message={error} onDismiss={() => setError('')} /> : null}

            <div className="mb-3">
              <label className="form-label" htmlFor="email">
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                className="form-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                aria-invalid={Boolean(error)}
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                className="form-control"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                aria-invalid={Boolean(error)}
                required
              />
            </div>

            <div className="mt-4 mb-4">
              <button type="submit" className="btn btn-primary form-control" disabled={busy}>
                {busy ? 'Signing in…' : 'SIGN IN'}
              </button>
            </div>

            {/* There is no password-reset flow on the server; the old link went
                to "/" and did nothing. */}
            <p className="text-center text-body-secondary small">
              Forgotten your password? Contact your administrator to have it reset.
            </p>
          </form>
        </div>

        <p className="text-center" style={{ background: '#ccd9f8', padding: '5px', borderRadius: '10px' }}>
          New user? <Link to="/signup">Create an account</Link>
        </p>
      </div>
    </div>
  );
};

export default Login;
