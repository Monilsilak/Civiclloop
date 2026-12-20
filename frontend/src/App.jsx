import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestOnly, RequireAuth } from './components/routes';
import AppLayout from './layouts/AppLayout';
import { AuditLogs, Users } from './pages/Admin';
import { ForgotPassword, Login, Register, ResetPassword, VerifyEmail } from './pages/AuthPages';
import Landing from './pages/Landing';
import Profile from './pages/Profile';
import ComplaintDetail from './pages/ComplaintDetail';
import Complaints from './pages/Complaints';
import NewComplaint from './pages/NewComplaint';
import Manage from './pages/Manage';
import Drafts from './pages/Drafts';
import AdminConfig from './pages/AdminConfig';
import { Analytics, PublicDashboard } from './pages/Insights';
import MapView from './pages/MapView';
import { Moderation, Notifications } from './pages/Community';
import Tasks from './pages/Tasks';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/public" element={<PublicDashboard />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route path="/app" element={<AppLayout />}>
          <Route index element={<Navigate to="complaints" replace />} />
          <Route path="complaints" element={<Complaints />} />
          <Route path="complaints/new" element={<NewComplaint />} />
          <Route path="complaints/:id" element={<ComplaintDetail />} />
          <Route path="profile" element={<Profile />} />
          <Route path="map" element={<MapView />} />
          <Route path="drafts" element={<Drafts />} />
          <Route path="notifications" element={<Notifications />} />
          <Route element={<RequireAuth roles={['field_worker']} />}>
            <Route path="tasks" element={<Tasks />} />
          </Route>
          <Route element={<RequireAuth roles={['community_manager', 'admin']} />}>
            <Route path="manage" element={<Manage />} />
            <Route path="moderation" element={<Moderation />} />
            <Route path="analytics" element={<Analytics />} />
          </Route>
          <Route element={<RequireAuth roles={['admin']} />}>
            <Route path="admin/users" element={<Users />} />
            <Route path="admin/config" element={<AdminConfig />} />
            <Route path="admin/audit-logs" element={<AuditLogs />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
