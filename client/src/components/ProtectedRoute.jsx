import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { hasPermission, isMasterAdminUser, pagePermission } from '../lib/accessPermissions';

/**
 * ProtectedRoute — blocks unauthenticated users.
 * Optional `roles` prop restricts to specific roles.
 * 
 * Usage in App.jsx:
 *   <Route element={<ProtectedRoute />}>           // Any logged-in user
 *   <Route element={<ProtectedRoute roles={['CEO']} />}>  // CEO only
 */
export function ProtectedRoute({ roles, masterAdminOnly = false, ceoOnly = false }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-sky-800" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const masterAdmin = isMasterAdminUser(user);
  const normalizedPath = location.pathname.replace(/\/$/, '') || '/';
  if (masterAdminOnly && !masterAdmin) {
    return <Navigate to="/dashboard" replace />;
  }
  if (ceoOnly && (user.role !== 'CEO' || masterAdmin)) {
    return <Navigate to="/dashboard" replace />;
  }
  if (masterAdmin && !['/access-control', '/profile', '/chat'].includes(normalizedPath)) {
    return <Navigate to="/access-control" replace />;
  }

  const pageAccess = pagePermission(location.pathname, location.search);
  const hasPageAccess = !pageAccess || hasPermission(user, pageAccess.module, pageAccess.action);

  if (!hasPageAccess) {
    return <Navigate to="/profile" replace />;
  }

  if (roles && !roles.includes(user.role) && !masterAdmin && !pageAccess) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
