import React from 'react';

const RecordVideoFieldset = ({ isVidProcessing, vidProcessingMsg, handlePrevious, handleNext, currentStep }) => {
  return (
    <fieldset style={{ display: currentStep[1] ? '' : 'none' }}>
      <legend className="fs-title">Record a short video</legend>
      <p className="fs-subtitle">
        Record about five seconds of your face. Look straight at the camera in even lighting and keep your whole face
        in frame.
      </p>

      <video id="myVideo" playsInline className="video-js vjs-default-skin" aria-label="Camera preview"></video>

      <div className="mt-3">
        {isVidProcessing ? (
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Processing…</span>
          </div>
        ) : null}

        {vidProcessingMsg?.message ? (
          <div className={`alert alert-${vidProcessingMsg.category || 'info'}`} role="status">
            {vidProcessingMsg.message}
          </div>
        ) : null}
      </div>

      <p className="small text-body-secondary">
        If nothing appears, allow camera access when your browser asks, then reload this page.
      </p>

      <button type="button" className="previous action-button-previous" onClick={handlePrevious}>
        Previous
      </button>
      <button type="button" className="next action-button" onClick={handleNext}>
        Next
      </button>
    </fieldset>
  );
};

export default RecordVideoFieldset;
