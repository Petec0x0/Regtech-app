import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthIllustration from 'components/AuthIllustration';
import AlertMessage from 'components/AlertMessage';
import { api } from '../api';

/** Field-level messages keyed by the path the server's validation returns. */
const describeError = (err, fallback) => {
  if (err?.details?.length) {
    return err.details.map((d) => `${d.path}: ${d.message}`).join(' ');
  }
  return err?.message || fallback;
};

const Signup = () => {
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.register(form);
      navigate('/login?signupSuccess=1', { replace: true });
    } catch (err) {
      setError(describeError(err, 'Unable to create your account'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="row mt-5">
      <AuthIllustration />
      <div className="col-sm-4">
        <div className="login-form">
          <h1 className="h5 text-center fw-bold">Create your account</h1>

          <form className="mt-4" onSubmit={handleSubmit} noValidate>
            {error ? <AlertMessage category="danger" message={error} onDismiss={() => setError('')} /> : null}

            <div className="mb-3">
              <label className="form-label" htmlFor="name">
                Full name
              </label>
              <input
                id="name"
                name="name"
                type="text"
                className="form-control"
                value={form.name}
                onChange={update('name')}
                autoComplete="name"
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label" htmlFor="email">
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                className="form-control"
                value={form.email}
                onChange={update('email')}
                autoComplete="email"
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
                value={form.password}
                onChange={update('password')}
                autoComplete="new-password"
                minLength={10}
                required
              />
              {/* Mirrors the server policy so it fails here rather than after a
                  round trip. The server remains the authority. */}
              <div className="form-text">At least 10 characters.</div>
            </div>

            <div className="mt-4 mb-4">
              <button type="submit" className="btn btn-primary form-control" disabled={busy}>
                {busy ? 'Creating account…' : 'CREATE ACCOUNT'}
              </button>
            </div>
          </form>
        </div>

        <p className="text-center" style={{ background: '#ccd9f8', padding: '5px', borderRadius: '10px' }}>
          Already registered? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
};

export default Signup;
