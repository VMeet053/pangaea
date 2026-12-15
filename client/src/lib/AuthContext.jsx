import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { hasPermission, isMasterAdminUser } from './accessPermissions';

const AuthContext = createContext(null);
const ACTIVE_BRANCH_HEADER = 'X-Active-Branch';
const FINANCIAL_YEAR_HEADER = 'X-Financial-Year';

export const getCurrentFinancialYear = (date = new Date()) => {
  const startYear = date.getMonth() >= 6 ? date.getFullYear() : date.getFullYear() - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
};

const setActiveBranchHeader = branchId => {
  if (branchId) axios.defaults.headers.common[ACTIVE_BRANCH_HEADER] = branchId;
  else delete axios.defaults.headers.common[ACTIVE_BRANCH_HEADER];
};

const setFinancialYearHeader = year => {
  if (year && year !== 'all') axios.defaults.headers.common[FINANCIAL_YEAR_HEADER] = year;
  else delete axios.defaults.headers.common[FINANCIAL_YEAR_HEADER];
};

const activeBranchStorageKey = userId => `pangaea_active_branch_${userId}`;
const financialYearStorageKey = userId => `pangaea_financial_year_${userId}`;

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accessibleBranches, setAccessibleBranches] = useState([]);
  const [activeBranchId, setActiveBranchId] = useState('');
  const [financialYear, setFinancialYear] = useState(getCurrentFinancialYear());
  const resourceCache = useRef(new Map()).current;
  const sessionInvalidated = useRef(false);

  const expireSession = () => {
    if (sessionInvalidated.current) return;
    sessionInvalidated.current = true;
    resourceCache.clear();
    setActiveBranchHeader('');
    setFinancialYearHeader('');
    setAccessibleBranches([]);
    setActiveBranchId('');
    setFinancialYear(getCurrentFinancialYear());
    setUser(null);
    try {
      window.sessionStorage.setItem('pangaea_session_expired', '1');
    } catch {
      // Session storage is only used to show a helpful message on the login page.
    }
  };

  useEffect(() => {
    // The public login/reset-password page has no session yet; avoid a
    // predictable 401 request there. Successful login still calls checkAuth().
    const publicPath = window.location.pathname.replace(/\/$/, '');
    if (publicPath === '/login' || publicPath === '/shared/forms' || publicPath === '/shared/client-lead') {
      setLoading(false);
      return;
    }
    checkAuth();
  }, []);

  const ensureAttendanceClockIn = async () => {
    try {
      await axios.post('/api/hr/attendance/clock-in?source=session_restore', {}, { withCredentials: true });
    } catch (error) {
      const detail = error.response?.data?.detail || '';
      if (!String(detail).toLowerCase().includes('already clocked in')) {
        console.error('Automatic attendance clock-in failed:', error);
      }
    }
  };

  const checkAuth = async () => {
    try {
      const [res, branchResponse] = await Promise.all([
        axios.get('/api/auth/me', { withCredentials: true, headers: { [ACTIVE_BRANCH_HEADER]: '' } }),
        axios.get('/api/meta/branches', { headers: { [ACTIVE_BRANCH_HEADER]: '' } }).catch(() => null),
      ]);
      const authenticatedUser = res.data;
      const branches = (Array.isArray(branchResponse?.data) ? branchResponse.data : [])
        .filter(branch => branch?._id && !branch.isDeleted);

      // The API login flow also clocks in server-side. This idempotent call
      // covers restored sessions and ensures the attendance page sees the
      // record immediately after authentication completes.
      await ensureAttendanceClockIn();

      const key = activeBranchStorageKey(authenticatedUser._id || authenticatedUser.id);
      const yearKey = financialYearStorageKey(authenticatedUser._id || authenticatedUser.id);
      let savedChoice = null;
      let savedYear = null;
      try { savedChoice = window.sessionStorage.getItem(key); } catch { /* Storage can be disabled. */ }
      try { savedYear = window.sessionStorage.getItem(yearKey); } catch { /* Storage can be disabled. */ }
      const hasSavedChoice = savedChoice !== null;
      const isAvailable = branchId => branches.some(branch => String(branch._id) === String(branchId));
      let selectedBranchId = '';
      if (hasSavedChoice && (!savedChoice || isAvailable(savedChoice)) && (savedChoice || authenticatedUser.role === 'CEO')) {
        selectedBranchId = savedChoice || '';
      } else if (isAvailable(authenticatedUser.branchId)) {
        selectedBranchId = String(authenticatedUser.branchId);
      } else if (branches.length && authenticatedUser.role !== 'CEO') {
        selectedBranchId = String(branches[0]._id);
      }
      const selectedFinancialYear = savedYear === 'all'
        ? 'all'
        : /^\d{4}-\d{2}$/.test(savedYear || '') ? savedYear : getCurrentFinancialYear();

      try { window.sessionStorage.setItem(key, selectedBranchId); } catch { /* Storage can be disabled. */ }
      try { window.sessionStorage.setItem(yearKey, selectedFinancialYear); } catch { /* Storage can be disabled. */ }
      setActiveBranchHeader(selectedBranchId);
      setFinancialYearHeader(selectedFinancialYear);
      setAccessibleBranches(branches);
      setActiveBranchId(selectedBranchId);
      setFinancialYear(selectedFinancialYear);
      sessionInvalidated.current = false;
      setUser(authenticatedUser);
      return authenticatedUser;
    } catch {
      // The response interceptor handles revoked/expired sessions. Keep the
      // current UI session during temporary network or server errors.
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return undefined;

    const interceptorId = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        const status = error.response?.status;
        const url = error.config?.url || '';
        const isAuthEndpoint = url.includes('/api/auth/');
        if (status === 401 && (!isAuthEndpoint || url.includes('/api/auth/me'))) {
          expireSession();
        }
        return Promise.reject(error);
      },
    );
    const requestInterceptorId = axios.interceptors.request.use(config => {
      const currentUrl = new URL(window.location.href);
      const params = currentUrl.searchParams;
      const explicitModule = params.get('module');
      const allowedModules = new Set(['leads', 'admissions', 'skill_assessment', 'tra']);
      let module = allowedModules.has(explicitModule) ? explicitModule : '';
      const path = currentUrl.pathname;
      if (!module && (path === '/admissions' || path.startsWith('/admissions/'))) module = 'admissions';
      if (!module && (path === '/skill-assessment' || path.startsWith('/skill-assessment/'))) module = 'skill_assessment';
      if (!module && path.startsWith('/leads') && params.get('serviceType')?.toUpperCase() === 'TRA') module = 'tra';

      const requestPath = String(config.url || '').split('?')[0];
      if (module && /^\/api\/(leads|documents|activities)(\/|$)/.test(requestPath)) {
        config.params = { ...(config.params || {}), module };
      }
      return config;
    });

    // A user can leave the CRM open without making requests. Periodically
    // verify the cookie so a login from another PC signs this page out too.
    const intervalId = window.setInterval(() => {
      axios.get('/api/auth/me', { withCredentials: true })
        .then(response => setUser(currentUser => (
          JSON.stringify(currentUser) === JSON.stringify(response.data) ? currentUser : response.data
        )))
        .catch((error) => {
          if (error.response?.status === 401) expireSession();
        });
    }, 15000);

    return () => {
      axios.interceptors.response.eject(interceptorId);
      axios.interceptors.request.eject(requestInterceptorId);
      window.clearInterval(intervalId);
    };
  }, [user, resourceCache]);

  const login = async (email, password) => {
    const res = await axios.post('/api/auth/login', { email, password }, { withCredentials: true });
    if (res.data.needsMfa) {
      return { needsMfa: true };
    }
    const user = await checkAuth();
    return { success: true, user };
  };

  const googleLogin = async (credential) => {
    const response = await axios.post('/api/auth/google/login', { credential }, { withCredentials: true });
    if (response.data.needsMfa) return { needsMfa: true };
    const user = await checkAuth();
    return { success: true, user };
  };

  const googleCreateAccount = async (credential, role, country, branchId) => {
    const payload = { credential, role };
    if (country) payload.country = country;
    if (branchId) payload.branchId = branchId;
    await axios.post('/api/auth/google/create-account', payload, { withCredentials: true });
    await checkAuth();
  };

  const createUserByAdmin = async (data) => {
    await axios.post('/api/auth/create-user', data, { withCredentials: true });
  };

  const verifyMfa = async (email, code) => {
    await axios.post('/api/auth/mfa', { email, code }, { withCredentials: true });
    return await checkAuth();
  };

  const logout = async () => {
    try {
      await axios.post('/api/auth/logout', {}, { withCredentials: true });
    } finally {
      sessionInvalidated.current = true;
      resourceCache.clear();
      setActiveBranchHeader('');
      setFinancialYearHeader('');
      setAccessibleBranches([]);
      setActiveBranchId('');
      setFinancialYear(getCurrentFinancialYear());
      setUser(null);
    }
  };

  const switchActiveBranch = nextBranchId => {
    const branchId = String(nextBranchId || '');
    if (branchId && !accessibleBranches.some(branch => String(branch._id) === branchId)) return;
    if (!branchId && !isCEO) return;
    if (branchId === String(activeBranchId || '')) return;
    try { window.sessionStorage.setItem(activeBranchStorageKey(user?._id || user?.id), branchId); } catch { /* Storage can be disabled. */ }
    setActiveBranchId(branchId);
    setActiveBranchHeader(branchId);
    window.location.reload();
  };

  const switchFinancialYear = nextYear => {
    const year = nextYear === 'all' ? 'all' : String(nextYear || '');
    if (year !== 'all' && !/^\d{4}-\d{2}$/.test(year)) return;
    if (year === financialYear) return;
    try { window.sessionStorage.setItem(financialYearStorageKey(user?._id || user?.id), year); } catch { /* Storage can be disabled. */ }
    resourceCache.clear();
    setFinancialYear(year);
    setFinancialYearHeader(year);
    window.location.reload();
  };

  const isCEO = user?.role === 'CEO';
  const isMasterAdmin = isMasterAdminUser(user);
  const isDirector = user?.role === 'DIRECTOR';
  const isHR = user?.role === 'HR';
  const isBranchAdmin = user?.role === 'BRANCH_ADMIN' || user?.role === 'ADMIN';
  const canEditLeads = user?.accessRoleId ? hasPermission(user, 'leads', 'edit') : isCEO || isDirector || isBranchAdmin;
  const canCreateAccounts = isCEO || (user?.accessRoleId ? hasPermission(user, 'team', 'entry') : isDirector);
  const canManageDirectors = isCEO || Boolean(user?.accessRoleId && hasPermission(user, 'team', 'list'));
  const canManageBranchAdmins = isCEO || (user?.accessRoleId ? hasPermission(user, 'team', 'list') : isDirector);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessibleBranches,
        activeBranchId,
        switchActiveBranch,
        financialYear,
        switchFinancialYear,
        resourceCache,
        loading,
        login,
        googleLogin,
        googleCreateAccount,
        createUserByAdmin,
        verifyMfa,
        logout,
        checkAuth,
        isCEO,
        isMasterAdmin,
        isDirector,
        isHR,
        isBranchAdmin,
        canEditLeads,
        canCreateAccounts,
        canManageDirectors,
        canManageBranchAdmins,
        hasPermission: (module, action = 'list') => hasPermission(user, module, action),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
