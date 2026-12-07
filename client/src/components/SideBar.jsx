import React from 'react';
import { PersonLinesFill, Pip } from 'react-bootstrap-icons';
import { Link, useLocation } from 'react-router-dom';

const SideBar = ({ open }) => {
  const { pathname } = useLocation();
  const linkClass = (match) => `nav-link${pathname.includes(match) ? ' active' : ''}`;

  return (
    <nav
      id="sidebarMenu"
      // `open` comes from the navbar toggler; d-md-block keeps it permanently
      // visible on desktop where the toggler is hidden.
      className={`col-md-3 col-lg-2 d-md-block bg-light sidebar collapse${open ? ' show' : ''}`}
      aria-label="Dashboard navigation"
    >
      <div className="sidebar-sticky pt-4">
        <ul className="nav flex-column">
          <li className="nav-item">
            <Link className={linkClass('customers')} to="customers">
              <PersonLinesFill className="feather" />
              Customers
            </Link>
          </li>
          <li className="nav-item">
            <Link className={linkClass('onboard-customer')} to="onboard-customer">
              <Pip className="feather" />
              Onboard Customer
            </Link>
          </li>
        </ul>
      </div>
    </nav>
  );
};

export default SideBar;
