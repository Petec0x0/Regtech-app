import React, { useEffect, useState } from 'react';

/**
 * Bootstrap 4 used `data-dismiss="alert"`, which does nothing in Bootstrap 5 and
 * is not how React should manage visibility anyway. Dismissal is now state, and
 * the message is announced to assistive technology.
 */
const AlertMessage = ({ category = 'info', message, onDismiss }) => {
  const [dismissed, setDismissed] = useState(false);

  // A newer message must become visible even if the previous one was dismissed.
  useEffect(() => {
    setDismissed(false);
  }, [message]);

  if (dismissed || !message) return null;

  const dismiss = () => {
    setDismissed(true);
    onDismiss?.();
  };

  return (
    <div className={`alert alert-${category} alert-dismissible text-center`} role="alert">
      {message}
      <button type="button" className="btn-close" aria-label="Dismiss" onClick={dismiss} />
    </div>
  );
};

export default AlertMessage;
