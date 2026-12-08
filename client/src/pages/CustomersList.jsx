import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import 'styles/customerlist.css';
import SpinLoader from 'components/SpinLoader';
import CustomerListTable from 'components/CustomerListTable';
import waitingIllustration from 'images/waiting-for-customer.svg';
import { api } from '../api';

const PAGE_SIZE = 25;

const CustomersList = () => {
  const navigate = useNavigate();

  const [customers, setCustomers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [status, setStatus] = useState('');
  // `search` is what is applied; `searchDraft` is what is typed, so filtering does
  // not fire a request on every keystroke.
  const [search, setSearch] = useState('');
  const [searchDraft, setSearchDraft] = useState('');
  const [page, setPage] = useState(1);

  const [state, setState] = useState('loading'); // loading | ready | error
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const payload = await api.customers({ page, limit: PAGE_SIZE, status, q: search });
      setCustomers(payload.data || []);
      setMeta(payload.meta || { page: 1, pages: 1, total: 0 });
      setState('ready');
    } catch (err) {
      // A 401 is handled by the auth provider, which redirects.
      setError(err.message || 'Could not load customers');
      setState('error');
    }
  }, [page, status, search]);

  useEffect(() => {
    load();
  }, [load]);

  const applySearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchDraft.trim());
  };

  return (
    <>
      <div className="d-flex justify-content-between flex-wrap flex-md-nowrap align-items-center pt-3 pb-2 mb-3 border-bottom gap-2">
        <h1 className="h2 mb-0">Customers</h1>
        <span className="text-body-secondary">{meta.total} total</span>
      </div>

      <form className="row g-2 mb-3" onSubmit={applySearch}>
        <div className="col-sm-5">
          <label className="form-label visually-hidden" htmlFor="search">
            Search by name or email
          </label>
          <input
            id="search"
            type="search"
            className="form-control"
            placeholder="Search name or email"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
          />
        </div>
        <div className="col-sm-3">
          <label className="form-label visually-hidden" htmlFor="status">
            Filter by status
          </label>
          <select
            id="status"
            className="form-select"
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="onboarded">Onboarded</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <div className="col-sm-2">
          <button type="submit" className="btn btn-outline-primary w-100">
            Search
          </button>
        </div>
      </form>

      {state === 'loading' ? <SpinLoader /> : null}

      {state === 'error' ? (
        <div className="text-center py-5">
          <p className="text-danger">{error}</p>
          <button type="button" className="btn btn-outline-primary" onClick={load}>
            Try again
          </button>
        </div>
      ) : null}

      {state === 'ready' && customers.length > 0 ? <CustomerListTable customers={customers} navigate={navigate} /> : null}

      {state === 'ready' && customers.length === 0 ? (
        <>
          <h2 className="h4 text-center text-body-secondary">
            {search || status ? 'No customers match this filter' : 'Your customers will appear here'}
          </h2>
          <div className="d-flex justify-content-center">
            <img src={waitingIllustration} alt="" />
          </div>
        </>
      ) : null}

      {state === 'ready' && meta.pages > 1 ? (
        <nav aria-label="Customer pages" className="d-flex justify-content-between align-items-center mt-3">
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span className="text-body-secondary small">
            Page {meta.page} of {meta.pages}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            disabled={page >= meta.pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </nav>
      ) : null}
    </>
  );
};

export default CustomersList;
