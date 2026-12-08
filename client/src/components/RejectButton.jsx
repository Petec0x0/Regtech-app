import React from 'react';
import { useStatusUpdate } from './AcceptButton';

const RejectButton = ({ linkId, navigate }) => {
  const { busy, update } = useStatusUpdate(linkId, navigate);

  const handleReject = () => {
    if (window.confirm('Reject this applicant? They will not be able to submit again with this link.')) {
      update('rejected');
    }
  };

  return (
    <button type="button" className="btn btn-danger ms-2" onClick={handleReject} disabled={busy}>
      {busy ? 'Working…' : 'Reject'}
    </button>
  );
};

export default RejectButton;
