import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { FileEarmarkText, Film } from 'react-bootstrap-icons';
import 'styles/profile.css';
import AcceptButton from 'components/AcceptButton';
import RejectButton from 'components/RejectButton';
import SpinLoader from 'components/SpinLoader';
import profileBg from 'images/profile_bg.jpg';
import { api, artifactUrl } from '../api';

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const Row = ({ label, children }) => (
  <tr>
    <th scope="row" className="fw-semibold">
      {label}
    </th>
    <td>{children || '—'}</td>
  </tr>
);

const VerificationBanner = ({ customer }) => {
  const { status, matchPercentage, method, checkedAt } = customer.verification || {};

  if (status === 'verified') {
    return (
      <div className="alert alert-success py-2" role="status">
        Server-side verification passed{typeof matchPercentage === 'number' ? ` (${matchPercentage}%)` : ''}.
        {method ? <span className="d-block small text-body-secondary">Method: {method}</span> : null}
      </div>
    );
  }
  if (status === 'failed') {
    return (
      <div className="alert alert-danger py-2" role="alert">
        The face in the document did not match the video
        {typeof matchPercentage === 'number' ? ` (${matchPercentage}%)` : ''}.
      </div>
    );
  }
  return (
    <div className="alert alert-warning py-2" role="status">
      Not verified. The percentage an applicant&rsquo;s own browser reports is never treated as a verification result.
      {checkedAt ? <span className="d-block small">Last checked {formatDate(checkedAt)}</span> : null}
    </div>
  );
};

const Profile = () => {
  const { customersId } = useParams();
  const navigate = useNavigate();

  const [isDataReady, setIsDataReady] = useState(false);
  const [customer, setCustomer] = useState(null);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('info');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const payload = await api.customer(customersId);
        if (!cancelled) {
          setCustomer(payload.data);
          setIsDataReady(true);
        }
      } catch (err) {
        if (cancelled) return;
        // 401 is redirected by the auth provider.
        if (err.status === 404) navigate('/not-found', { replace: true });
        else setError(err.message || 'Could not load this customer');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customersId, navigate]);

  if (error) {
    return (
      <div className="container py-4">
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
        <Link className="btn btn-outline-primary" to="/dashboard/customers">
          Back to customers
        </Link>
      </div>
    );
  }

  if (!isDataReady || !customer) return <SpinLoader />;

  return (
    <div className="container pb-5">
      <div className="row">
        <div className="col-md-12 col-sm-12 col-xs-12 image-section">
          <img src={profileBg} alt="" />
        </div>

        <div className="row user-left-part">
          <div className="col-md-3 col-sm-3 col-xs-12 user-profil-part pull-left">
            <div className="row">
              <div className="col-md-12 user-image text-center">
                {customer.hasThumbnail ? (
                  <img
                    src={artifactUrl(customer.linkId, 'thumbnail')}
                    alt={`Photo of ${customer.name || 'applicant'}`}
                    className="rounded-circle"
                  />
                ) : (
                  <span
                    className="rounded-circle bg-light d-inline-flex align-items-center justify-content-center text-body-secondary fw-semibold"
                    style={{ width: 96, height: 96, fontSize: '2rem' }}
                    aria-hidden="true"
                  >
                    {(customer.name || '?').trim().charAt(0).toUpperCase()}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-12">
          <VerificationBanner customer={customer} />
        </div>

        <div className="col-md-12 d-flex justify-content-end gap-2">
          <AcceptButton linkId={customer.linkId} navigate={navigate} />
          <RejectButton linkId={customer.linkId} navigate={navigate} />
        </div>

        <div className="container mt-3">
          <ul className="nav nav-tabs" role="tablist">
            <li className="nav-item" role="presentation">
              <button
                type="button"
                className={`nav-link${activeTab === 'info' ? ' active' : ''}`}
                role="tab"
                aria-selected={activeTab === 'info'}
                onClick={() => setActiveTab('info')}
              >
                Personal info
              </button>
            </li>
            <li className="nav-item" role="presentation">
              <button
                type="button"
                className={`nav-link${activeTab === 'files' ? ' active' : ''}`}
                role="tab"
                aria-selected={activeTab === 'files'}
                onClick={() => setActiveTab('files')}
              >
                Documents &amp; video
              </button>
            </li>
          </ul>

          <div className="tab-content">
            {activeTab === 'info' ? (
              <div className="container py-3" role="tabpanel">
                <table className="table table-striped">
                  <caption className="visually-hidden">Personal details supplied by the applicant</caption>
                  <tbody>
                    <Row label="Name">{customer.name}</Row>
                    <Row label="Email address">{customer.email}</Row>
                    <Row label="Phone number">{customer.phoneNo}</Row>
                    <Row label="Passport number">{customer.passportNo}</Row>
                    <Row label="Date of birth">{formatDate(customer.dateOfBirth)}</Row>
                    <Row label="Nationality">{customer.nationality}</Row>
                    <Row label="Country of residence">{customer.countryOfResidence}</Row>
                    <Row label="Address">{customer.address}</Row>
                    <Row label="Occupation">{customer.occupation}</Row>
                    <Row label="Status">{customer.status}</Row>
                    <Row label="Submitted">{formatDate(customer.submittedAt)}</Row>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="container py-3" role="tabpanel">
                {customer.hasDocument ? (
                  <div className="pb-4">
                    <a href={artifactUrl(customer.linkId, 'document')} target="_blank" rel="noopener noreferrer">
                      <FileEarmarkText /> <strong>Open uploaded document</strong>
                    </a>
                    <div className="mt-2">
                      <img
                        src={artifactUrl(customer.linkId, 'document')}
                        alt="Uploaded identity document"
                        style={{ maxWidth: '100%' }}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-body-secondary">No document submitted yet.</p>
                )}

                {customer.hasVideo ? (
                  <div>
                    <a href={artifactUrl(customer.linkId, 'video')} target="_blank" rel="noopener noreferrer">
                      <Film /> <strong>Open recorded video</strong>
                    </a>
                    <div className="mt-2">
                      <video width="320" height="240" controls>
                        <source src={artifactUrl(customer.linkId, 'video')} type="video/webm" />
                        Your browser does not support the video tag.
                      </video>
                    </div>
                  </div>
                ) : (
                  <p className="text-body-secondary">No video submitted yet.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;
