import React, { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import 'styles/dashboard.css';
import NavBar from 'components/NavBar';
import SideBar from 'components/SideBar';

const DashboardLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    document.body.style.backgroundColor = '#fff';
  }, []);

  return (
    <>
      <a href="#main-content" className="visually-hidden-focusable">
        Skip to main content
      </a>

      <NavBar sidebarOpen={sidebarOpen} onToggleSidebar={() => setSidebarOpen((open) => !open)} />

      <div className="container-fluid">
        <div className="row">
          <SideBar open={sidebarOpen} />
          <main id="main-content" role="main" className="col-md-9 ms-sm-auto col-lg-10 px-md-4">
            <Outlet />
          </main>
        </div>
      </div>
    </>
  );
};

export default DashboardLayout;
