import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { useAuth } from './context/useAuth';
import RoleRoute from './routes/RoleRoute';
import Login from './pages/auth/Login';
import PasswordReset from './pages/auth/PasswordReset';
import ForgotPassword from './pages/auth/ForgotPassword'; // Imported the new forgot password page
import HomePage from './pages/public/HomePage';
import AllCoursesPage from './pages/public/AllCoursesPage';
import CourseApplicationPage from './pages/public/CourseApplicationPage';
import AdminDashboard from './pages/admin/AdminDashboard';
import UserManagement from './pages/admin/UserManagement';
import SystemLogs from './pages/admin/SystemLogs';
import AdminCourses from './pages/admin/AdminCourses';
import Applications from './pages/admin/Applications';
import AdminSettings from './pages/admin/AdminSettings';
import AdminHomepage from './pages/admin/AdminHomepage';
import SupportInbox from './pages/admin/SupportInbox';
import TutorDashboard from './pages/tutor/TutorDashboard';
import StudentTracker from './pages/tutor/StudentTracker';
import StudentDashboard from './pages/student/StudentDashboard';
import StudentReviews from './pages/student/StudentReviews';
import MyLearning from './pages/student/MyLearning';
import FinanceDashboard from './pages/accountant/FinanceDashboard';
import PayrollDashboard from './pages/accountant/PayrollDashboard';
import Profile from './pages/Profile';
import CourseWorkspace from './pages/CourseWorkspace';
import { api } from './lib/api';
const LiveCourse = lazy(() => import('./pages/LiveCourse'));
import './App.css';
import NavIcon from './components/shared/NavIcon';
import BrandMark from './components/BrandMark';
import AiAssistant from './components/AiAssistant';

const navigation = {
  admin: [
    { to: '/admin', label: 'Overview', icon: 'overview', end: true },
    { to: '/admin/courses', label: 'Courses', icon: 'courses' },
    { to: '/admin/homepage', label: 'Homepage & stories', icon: 'homepage' },
    { to: '/admin/applications', label: 'Applications', icon: 'applications' },
    { to: '/admin/payments', label: 'Payments', icon: 'payments' },
    { to: '/admin/payroll', label: 'Payroll & spending', icon: 'people' },
    { to: '/admin/users', label: 'People', icon: 'people' },
    { to: '/admin/support', label: 'Support inbox', icon: 'people' },
    { to: '/admin/logs', label: 'System logs', icon: 'logs' },
    { to: '/admin/settings', label: 'Platform settings', icon: 'settings' },
  ],
  tutor: [
    { to: '/tutor', label: 'My courses', icon: 'courses', end: true },
    { to: '/tutor/assignments', label: 'Assignments', icon: 'assignments' },
    { to: '/tutor/syllabus', label: 'Syllabus & resources', icon: 'resources' },
    { to: '/tutor/practical', label: 'Practical sessions', icon: 'practical' },
    { to: '/tutor/students', label: 'Students', icon: 'people' },
  ],
  student: [
    { to: '/student', label: 'Explore courses', icon: 'explore', end: true },
    { to: '/student/learning', label: 'My learning', icon: 'learning' },
    { to: '/student/assignments', label: 'Assignments', icon: 'assignments' },
    { to: '/student/syllabus', label: 'Syllabus & resources', icon: 'resources' },
    { to: '/student/practical', label: 'Practical sessions', icon: 'practical' },
    { to: '/student/reviews', label: 'My course reviews', icon: 'reviews' },
  ],
  accountant: [
    { to: '/accountant', label: 'Payments', icon: 'payments', end: true },
    { to: '/accountant/payroll', label: 'Payroll & spending', icon: 'people' },
  ],
};

function DashboardLayout() {
  const { user, logout, passwordMessage, setPasswordMessage } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const location = useLocation();
  const roleNav = (navigation[user.role === 'support' ? 'admin' : user.role] || []).filter(item => {
    if (user.role !== 'admin' && user.role !== 'support') return true;
    if (user.is_super_admin) return true;
    const permission = item.to.replace('/admin/', '').replace('/admin', 'overview');
    return (user.admin_permissions || []).includes(permission);
  });
  const navItems = [...roleNav, { to: '/profile', label: 'My profile', icon: 'profile' }];
  const visibleNavItems = navItems.filter(item => item.label.toLowerCase().includes(navSearch.trim().toLowerCase()));
  const displayName = user.full_name || user.fullName || user.email;

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  useEffect(() => {
    api('/audit/page-view', { method: 'POST', body: JSON.stringify({ page: location.pathname }) })
      .catch(error => console.error('Could not record page activity:', error));
  }, [location.pathname]);

  return (
    <div className="app-shell">
      {menuOpen && <button className="mobile-nav-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar${menuOpen ? ' sidebar-open' : ''}`} id="dashboard-navigation">
        <button type="button" className="mobile-nav-close" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>×</button>
        <Link className="sidebar-brand" to={user.role === 'support' ? '/admin/support' : `/${user.role}`} onClick={() => setMenuOpen(false)}>
          <BrandMark small />
          <span><strong>Lish</strong><small>LEARNING HUB</small></span>
        </Link>
        <div className="workspace-label">WORKSPACE</div>
        <label className="sidebar-search"><span className="sr-only">Search navigation</span><input type="search" value={navSearch} onChange={event => setNavSearch(event.target.value)} placeholder="Search navigation…" /></label>
        <nav className="side-nav" aria-label="Main navigation">
          {visibleNavItems.map(item => (
            <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <span className="nav-icon"><NavIcon name={item.icon} /></span>
              {item.label}
            </NavLink>
          ))}
          {!visibleNavItems.length && <p className="sidebar-search-empty">No navigation pages found.</p>}
        </nav>
        <div className="sidebar-bottom">
          <AiAssistant embedded onOpen={() => setMenuOpen(false)} />
          <div className="profile-row">
            <div className="avatar">{user.profile_image_url ? <img src={user.profile_image_url} alt="" /> : displayName.slice(0, 1).toUpperCase()}</div>
            <div className="profile-details"><strong>{displayName}</strong><span>{user.role}</span></div>
            <button type="button" className="logout-button" aria-label="Sign out" title="Sign out" onClick={logout}>Log out <span aria-hidden="true">↗</span></button>
          </div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-heading">
            <button type="button" className="mobile-menu-toggle" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} aria-controls="dashboard-navigation" onClick={() => setMenuOpen(open => !open)}>
              <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span>
            </button>
            <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{user.role}</strong></div>
          </div>
          <div className="topbar-right">
            <span className="online-dot" />
            <span>All systems ready</span>
            <div className="avatar avatar-top">{user.profile_image_url ? <img src={user.profile_image_url} alt="" /> : displayName.slice(0, 1).toUpperCase()}</div>
          </div>
        </header>
        <div className="page-content">
          {passwordMessage && <div className="notice notice-success" role="status">{passwordMessage} <button type="button" className="auth-back-button" onClick={() => setPasswordMessage('')}>Dismiss</button></div>}
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function AppRoutes() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="app-loading">Restoring your session…</div>;
  if (user?.must_reset_password && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/courses" element={<AllCoursesPage />} />
      <Route path="/apply/:courseId" element={<CourseApplicationPage />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Navigate to="/login" replace />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/change-password" element={<PasswordReset />} />
      <Route element={<RoleRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/profile" element={<Profile />} />
          <Route path="/admin" element={<RoleRoute roles={['admin', 'support']} />}>
            <Route index element={<AdminDashboard />} />
            <Route path="courses" element={<AdminCourses />} />
            <Route path="homepage" element={<AdminHomepage />} />
            <Route path="applications" element={<Applications />} />
            <Route path="payments" element={<FinanceDashboard role="admin" />} />
            <Route path="payroll" element={<PayrollDashboard role="admin" />} />
            <Route path="users" element={<UserManagement />} />
            <Route path="support" element={<SupportInbox />} />
            <Route path="logs" element={<SystemLogs />} />
            <Route path="settings" element={<AdminSettings />} />
          </Route>
          <Route path="/support" element={<RoleRoute roles={['support']} />}>
            <Route index element={<Navigate to="/admin/support" replace />} />
          </Route>
          <Route path="/tutor" element={<RoleRoute roles={['tutor']} />}>
            <Route index element={<TutorDashboard />} />
            <Route path="assignments" element={<CourseWorkspace role="tutor" area="assignments" />} />
            <Route path="syllabus" element={<CourseWorkspace role="tutor" area="syllabus" />} />
            <Route path="practical" element={<CourseWorkspace role="tutor" area="practical" />} />
            <Route path="students" element={<StudentTracker />} />
            <Route path="live/:courseId" element={<Suspense fallback={<div>Loading classroom…</div>}><LiveCourse /></Suspense>} />
          </Route>
          <Route path="/student" element={<RoleRoute roles={['student']} />}>
            <Route index element={<StudentDashboard />} />
            <Route path="learning" element={<MyLearning />} />
            <Route path="assignments" element={<CourseWorkspace role="student" area="assignments" />} />
            <Route path="syllabus" element={<CourseWorkspace role="student" area="syllabus" />} />
            <Route path="practical" element={<CourseWorkspace role="student" area="practical" />} />
            <Route path="reviews" element={<StudentReviews />} />
            <Route path="live/:courseId" element={<Suspense fallback={<div>Loading classroom…</div>}><LiveCourse /></Suspense>} />
          </Route>
          <Route path="/accountant" element={<RoleRoute roles={['accountant']} />}>
            <Route index element={<FinanceDashboard />} />
            <Route path="payroll" element={<PayrollDashboard />} />
          </Route>
          <Route path="*" element={<Navigate to={user ? `/${user.role}` : '/login'} replace />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to={user ? `/${user.role}` : '/login'} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}