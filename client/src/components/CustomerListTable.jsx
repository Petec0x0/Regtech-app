import React from 'react';
import { artifactUrl } from '../api';

const STATUS_CLASS = {
  pending: 'bg-secondary',
  onboarded: 'bg-success',
  rejected: 'bg-danger',
};

/**
 * Verification column.
 *
 * This used to render `customer.validaition` — a percentage the applicant's own
 * browser calculated and posted — in green above 50. It was the reviewer's only
 * signal and it was entirely self-reported. The cell now shows the server-side
 * verification state, and an unverified applicant is clearly marked rather than
 * accidentally blessed with a number they supplied themselves.
 */
const VerificationCell = ({ customer }) => {
  const { status, matchPercentage, method } = customer.verification || {};

  if (status === 'verified') {
    return (
      <span className="badge bg-success">
        Verified{typeof matchPercentage === 'number' ? ` ${matchPercentage}%` : ''}
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="badge bg-danger">
        No match{typeof matchPercentage === 'number' ? ` ${matchPercentage}%` : ''}
      </span>
    );
  }
  if (!customer.submittedAt) {
    return <span className="text-body-secondary">Not submitted</span>;
  }
  return (
    <span className="badge bg-warning text-dark" title="Awaiting server-side verification or manual review">
      Unverified
    </span>
  );
};

const CustomerListTable = ({ customers, navigate }) => {
  return (
    <div className="table-responsive">
      <table className="table table-striped table-hover align-middle">
        <caption className="visually-hidden">
          Customer list. Select a row to open the applicant&rsquo;s record.
        </caption>
        <thead className="table-light">
          <tr>
            <th scope="col" style={{ width: '56px' }}>
              <span className="visually-hidden">Photo</span>
            </th>
            <th scope="col">Customer name</th>
            <th scope="col">Email</th>
            <th scope="col">Verification</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr
              key={customer.linkId}
              // Every customer is listed. The previous filter on `customer.phoneNo`
              // meant anyone who had not yet completed onboarding — precisely the
              // people an agent needs to chase — was invisible.
              onClick={() => navigate(`/dashboard/customers/${customer.linkId}`)}
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  navigate(`/dashboard/customers/${customer.linkId}`);
                }
              }}
              style={{ cursor: 'pointer' }}
            >
              <td>
                {customer.hasThumbnail === false ? (
                  <span
                    className="rounded-circle bg-light d-inline-flex align-items-center justify-content-center text-body-secondary fw-semibold"
                    style={{ width: 40, height: 40 }}
                    aria-hidden="true"
                  >
                    {(customer.name || '?').trim().charAt(0).toUpperCase()}
                  </span>
                ) : (
                  <img
                    src={artifactUrl(customer.linkId, 'thumbnail')}
                    className="rounded-circle bg-light"
                    alt={customer.name ? `Photo of ${customer.name}` : 'Applicant photo'}
                    style={{ width: 40, height: 40, objectFit: 'cover' }}
                    onError={(event) => {
                      // No artifact stored yet: the endpoint 404s, so hide the
                      // broken image rather than showing the browser's icon.
                      event.currentTarget.style.visibility = 'hidden';
                    }}
                  />
                )}
              </td>
              <td>{customer.name || <span className="text-body-secondary">— not provided —</span>}</td>
              <td className="text-primary">{customer.email}</td>
              <td>
                <VerificationCell customer={customer} />
              </td>
              <td>
                <span className={`badge ${STATUS_CLASS[customer.status] || 'bg-secondary'}`}>{customer.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default CustomerListTable;
