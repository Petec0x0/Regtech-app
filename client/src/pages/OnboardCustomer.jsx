import React, { useState } from 'react';
import AlertMessage from 'components/AlertMessage';
import AuthIllustration from 'components/AuthIllustration';
import { api } from '../api';

const OnboardCustomer = () => {
  const [form, setForm] = useState({ name: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const payload = await api.invite(form);
      setResult(payload.data);
    } catch (err) {
      setError(err.message || 'Could not create the invitation');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="row mt-4">
      <AuthIllustration />
      <div className="col-sm-5">
        <h1 className="h4">Onboard a customer</h1>
        <p className="text-body-secondary">
          Sends an invitation with a personal link the customer uses to submit their document and a short video.
        </p>

        {error ? <AlertMessage category="danger" message={error} onDismiss={() => setError('')} /> : null}

        {result ? (
          <div className="alert alert-success" role="status">
            <p className="fw-semibold mb-2">
              {result.emailSent ? `Invitation emailed to ${form.email}.` : 'Customer created, but the email failed.'}
            </p>
            {!result.emailSent && result.emailReason ? (
              <p className="small text-danger mb-2">Reason: {result.emailReason}</p>
            ) : null}
            <label className="form-label small fw-semibold" htmlFor="onboarding-link">
              Onboarding link
            </label>
            <input
              id="onboarding-link"
              className="form-control form-control-sm mb-2"
              readOnly
              value={result.onboardingUrl}
              onFocus={(event) => event.currentTarget.select()}
            />
            <p className="small text-body-secondary mb-0">
              Copy and send this manually if the email was not delivered.
            </p>
          </div>
        ) : null}

        <form className="mt-3" onSubmit={handleSubmit} noValidate>
          <div className="mb-3">
            <label className="form-label" htmlFor="customer-name">
              Customer name
            </label>
            <input
              id="customer-name"
              type="text"
              className="form-control"
              value={form.name}
              onChange={update('name')}
              autoComplete="off"
              required
            />
          </div>

          <div className="mb-3">
            <label className="form-label" htmlFor="customer-email">
              Customer email
            </label>
            <input
              id="customer-email"
              type="email"
              className="form-control"
              value={form.email}
              onChange={update('email')}
              autoComplete="off"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Sending…' : 'Generate link'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default OnboardCustomer;
