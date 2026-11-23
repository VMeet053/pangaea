import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { hasPermission, isMasterAdminUser } from './accessPermissions';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const resourceCache = useRef(new Map()).current;
  const sessionInvalidated = useRef(false);

  const expireSession = () => {
    if (sessionInvalidated.current) return;
    sessionInvalidated.current = true;
    resourceCache.clear();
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

  const checkAuth = async () => {
    try {
      const res = await axios.get('/api/auth/me', { withCredentials: true });
      sessionInvalidated.current = false;
      setUser(res.data);
      return res.data;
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
        .then(response => setUser(response.data))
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
      setUser(null);
    }
  };

  const isCEO = user?.role === 'CEO';
  const isMasterAdmin = isMasterAdminUser(user);
  const isDirector = user?.role === 'DIRECTOR';
  const isHR = user?.role === 'HR';
  const isBranchAdmin = user?.role === 'BRANCH_ADMIN' || user?.role === 'ADMIN';
  const canEditLeads = user?.accessRoleId ? hasPermission(user, 'leads', 'edit') : isCEO || isDirector || isBranchAdmin;
  const canCreateAccounts = isCEO || isDirector;
  const canManageDirectors = isCEO;
  const canManageBranchAdmins = isCEO || isDirector;

  return (
    <AuthContext.Provider
      value={{
        user,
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
