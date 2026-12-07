import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import './App.css';
import Layout from 'pages/Layout';
import Login from 'pages/Login';
import Signup from 'pages/Signup';
import NotFound from 'pages/NotFound';
import DashboardLayout from 'pages/DashboardLayout';
import CustomersList from 'pages/CustomersList';
import OnboardCustomer from 'pages/OnboardCustomer';
import CustomerOnboarding from 'pages/CustomerOnboarding';
import Profile from 'pages/Profile';
import { ProtectedRoute, PublicOnlyRoute } from './auth';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Navigate to="/login" replace />} />
        <Route
          path="signup"
          element={
            <PublicOnlyRoute>
              <Signup />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="login"
          element={
            <PublicOnlyRoute>
              <Login />
            </PublicOnlyRoute>
          }
        />
        {/* Applicant-facing: reached from the emailed link, has no session. */}
        <Route path="live-onboarding/:customerLink" element={<CustomerOnboarding />} />
      </Route>

      <Route
        path="dashboard"
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="customers" replace />} />
        <Route path="customers" element={<CustomersList />} />
        <Route path="customers/:customersId" element={<Profile />} />
        <Route path="onboard-customer" element={<OnboardCustomer />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export default App;
