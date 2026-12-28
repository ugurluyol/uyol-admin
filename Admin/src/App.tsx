import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext';
import { PanelModeProvider } from './context/PanelModeContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/ui/Toast';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { Layout } from './components/layout/Layout';
import Skeleton from './components/ui/Skeleton';
import Login from './pages/Login/Login';
import AcceptInvite from './pages/Login/AcceptInvite';
import Users from './pages/Users/Users';
import DeletedUsers from './pages/Users/DeletedUsers';
import Drivers from './pages/Drivers/Drivers';
import Promocodes from './pages/Promocodes/Promocodes';
import Cars from './pages/Cars/Cars';
import Rules from './pages/Rules/Rules';
import ComfortAdvantages from './pages/ComfortAdvantages/ComfortAdvantages';
import Settings from './pages/Settings/Settings';
import Reports from './pages/Reports/Reports';
import Analytics from './pages/Analytics/Analytics';
import Notifications from './pages/Notifications/Notifications';
import PotentialCustomers from './pages/PotentialCustomers/PotentialCustomers';
import { MyLeads } from './pages/PotentialCustomers/MyLeads';
import { Reviews } from './pages/Reviews/Reviews';
import { Complaints } from './pages/Complaints/Complaints';
import ChatTemplates from './pages/ChatTemplates/ChatTemplates';
import Bookings from './pages/OCM/Bookings';
import Packages from './pages/OCM/Packages';
import PackagePricing from './pages/OCM/PackagePricing';
import Customers from './pages/OCM/Customers';
import Mail from './pages/Mail/Mail';
import MailAccounts from './pages/Mail/MailAccounts';

const Dashboard = lazy(() => import('./pages/Dashboard/Dashboard'));
const Regions = lazy(() => import('./pages/Regions/Regions'));
const LandingAnalytics = lazy(() => import('./pages/LandingAnalytics/LandingAnalytics'));
const TasksPage = lazy(() => import('./pages/Tasks/TasksPage'));
const SupportChat = lazy(() => import('./pages/Support/SupportChat'));
const ErpWorkspace = lazy(() => import('./pages/ERP/ErpWorkspace'));
const AccountsHub = lazy(() => import('./pages/Accounts/AccountsHub'));
const ServerMonitoringPage = lazy(() => import('./pages/Monitoring/ServerMonitoringPage'));

const PageFallback = () => (
  <div className="space-y-4">
    <Skeleton className="h-10 w-64" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
    <Skeleton className="h-72 w-full" />
  </div>
);


// Initialize TanStack Query Client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: false,
    },
  },
});

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <PanelModeProvider>
              <Routes>
                {/* Public Authentication Routes */}
                <Route path="/login" element={<Login />} />
                <Route path="/accept-invite" element={<AcceptInvite />} />

                {/* Secured Dashboard Pages wrapped in Layout */}
                <Route element={<ProtectedRoute />}>
                  <Route element={<Layout />}>
                    <Route
                      path="/dashboard"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <Dashboard />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/admin/regions"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <Regions />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/admin/landing-analytics"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <LandingAnalytics />
                        </Suspense>
                      }
                    />
                    <Route path="/ocm/bookings" element={<Bookings />} />
                    <Route path="/ocm/packages" element={<Packages />} />
                    <Route path="/ocm/package-pricing" element={<PackagePricing />} />
                    <Route path="/ocm/customers" element={<Customers />} />
                    <Route path="/users" element={<Users />} />
                    <Route path="/deleted-users" element={<DeletedUsers />} />
                    <Route path="/users/deleted" element={<DeletedUsers />} />
                    <Route path="/drivers" element={<Drivers />} />
                    <Route path="/promocodes" element={<Promocodes />} />
                    <Route path="/cars" element={<Cars />} />
                    <Route path="/rules" element={<Rules />} />
                    <Route path="/advantages" element={<ComfortAdvantages />} />
                    <Route path="/reports" element={<Reports />} />
                    <Route path="/potential-customers" element={<PotentialCustomers />} />
                    <Route path="/reviews" element={<Reviews />} />
                    <Route path="/complaints" element={<Complaints />} />
                    <Route path="/admin/tasks" element={<Navigate to="/tasks/board" replace />} />
                    <Route path="/employee/tasks" element={<Navigate to="/tasks/board" replace />} />
                    <Route
                      path="/tasks"
                      element={<Navigate to="/tasks/board" replace />}
                    />
                    <Route
                      path="/tasks/board"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <TasksPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/tasks/list"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <TasksPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/tasks/calendar"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <TasksPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/tasks/reports"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <TasksPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/tasks/settings"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <TasksPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/tasks/:code"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <TasksPage />
                        </Suspense>
                      }
                    />
                    <Route path="/employee/leads" element={<MyLeads />} />
                    <Route path="/analytics" element={<Analytics />} />
                    <Route path="/notifications" element={<Notifications />} />
                    <Route
                      path="/support"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <SupportChat />
                        </Suspense>
                      }
                    />
                    <Route path="/chat-templates" element={<ChatTemplates />} />
                    <Route path="/mail" element={<Mail />} />
                    <Route path="/mail/accounts" element={<MailAccounts />} />
                    <Route
                      path="/admin/accounts"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <AccountsHub />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/admin/servers"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <ServerMonitoringPage />
                        </Suspense>
                      }
                    />
                    <Route path="/settings" element={<Settings />} />
                    <Route path="/erp" element={<Navigate to="/erp/overview" replace />} />
                    <Route
                      path="/erp/*"
                      element={
                        <Suspense fallback={<PageFallback />}>
                          <ErpWorkspace />
                        </Suspense>
                      }
                    />
                  </Route>
                </Route>

                {/* Global Fallback Redirects */}
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
              </PanelModeProvider>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

export default App;
