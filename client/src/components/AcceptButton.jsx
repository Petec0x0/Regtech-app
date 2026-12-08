import React, { useState } from 'react';
import { api } from '../api';

/**
 * Shared implementation for the approve and reject actions.
 *
 * Both previously swallowed failures into alert() and ignored the response status
 * beyond 401. Approval can now be refused by the server when the applicant has not
 * passed verification, and that reason is surfaced to the reviewer.
 */
export const useStatusUpdate = (linkId, navigate) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const update = async (status) => {
    setBusy(true);
    setError('');
    try {
      await api.setStatus(linkId, status);
      navigate('/dashboard/customers');
    } catch (err) {
      setError(err.message || `Could not mark as ${status}`);
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, update };
};

const AcceptButton = ({ linkId, navigate }) => {
  const { busy, error, update } = useStatusUpdate(linkId, navigate);

  return (
    <>
      {error ? (
        <div className="alert alert-warning py-2 me-2" role="alert">
          {error}
        </div>
      ) : null}
      <button type="button" className="btn btn-success" onClick={() => update('onboarded')} disabled={busy}>
        {busy ? 'Working…' : 'Onboard'}
      </button>
    </>
  );
};

export default AcceptButton;
