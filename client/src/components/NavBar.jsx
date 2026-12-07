import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import logo from 'images/logo.png';
import { useAuth } from '../auth';

const NavBar = ({ sidebarOpen, onToggleSidebar }) => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <nav className="navbar navbar-expand-md navbar-light bg-white sticky-top flex-md-nowrap p-0 shadow">
      <Link className="navbar-brand col-md-3 col-lg-2 me-0 px-3" to="/dashboard/customers">
        <img src={logo} alt="" height={40} width={40} /> <span className="logo-text">Logo</span>
      </Link>

      {/* Bootstrap 5 renamed data-toggle to data-bs-toggle, so the old attribute
          did nothing. The collapse is driven by React state held in
          DashboardLayout, which also renders the sidebar it controls. */}
      <button
        className="navbar-toggler position-absolute d-md-none collapsed"
        type="button"
        aria-controls="sidebarMenu"
        aria-expanded={Boolean(sidebarOpen)}
        aria-label="Toggle navigation"
        onClick={onToggleSidebar}
      >
        <span className="navbar-toggler-icon"></span>
      </button>

      <div className="navbar-nav px-3 ms-auto align-items-center">
        {user?.email ? (
          <span className="navbar-text small text-body-secondary me-3">{user.email}</span>
        ) : null}
        <button type="button" className="btn btn-light" onClick={handleSignOut}>
          Sign out
        </button>
      </div>
    </nav>
  );
};

export default NavBar;
