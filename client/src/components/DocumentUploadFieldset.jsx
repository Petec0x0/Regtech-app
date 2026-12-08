import React from 'react';

/** Mirrors the server's upload allowlist so a rejected file is caught before it
 *  is sent rather than as an opaque 413 from the API. */
export const ACCEPTED_DOCUMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

const DocumentUploadFieldset = ({ isDocProcessing, docProcessingMsg, handleSelectDocument, handleNext, currentStep }) => {
  return (
    <fieldset style={{ display: currentStep[0] ? '' : 'none' }}>
      <legend className="fs-title">Document upload</legend>
      <p className="fs-subtitle">Upload a photo or scan of your identity document, such as your passport.</p>

      <label className="form-label" htmlFor="document-input">
        Identity document (JPEG, PNG or WebP, up to 25 MB)
      </label>
      <input
        id="document-input"
        onChange={handleSelectDocument}
        type="file"
        name="document"
        className="form-control"
        accept={ACCEPTED_DOCUMENT_TYPES.join(',')}
      />

      <div className="mt-3">
        {isDocProcessing ? (
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Processing…</span>
          </div>
        ) : null}

        {docProcessingMsg?.message ? (
          <div className={`alert alert-${docProcessingMsg.category || 'info'}`} role="status">
            {docProcessingMsg.message}
          </div>
        ) : null}
      </div>

      <button type="button" className="next action-button" onClick={handleNext}>
        Next
      </button>
    </fieldset>
  );
};

export default DocumentUploadFieldset;
