export const PERMISSION_ACTIONS = [
  { key: 'entry', label: 'Entry' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
  { key: 'list', label: 'List' },
  { key: 'reminder', label: 'Reminder' },
  { key: 'payment', label: 'Payment' },
];

export const ACCESS_MODULES = [
  { key: 'dashboard', label: 'Dashboard', actions: ['list'] },
  { key: 'useful_links', label: 'Useful Links', actions: ['list'] },
  { key: 'leads', label: 'Leads', actions: PERMISSION_ACTIONS.map(action => action.key) },
  { key: 'immigration', label: 'Immigration Pipeline', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'appointments', label: 'Appointments', actions: ['entry', 'edit', 'delete', 'list', 'reminder'] },
  { key: 'client_portal', label: 'Client Portal', actions: ['entry', 'edit', 'list'] },
  { key: 'admissions', label: 'Admissions', actions: PERMISSION_ACTIONS.map(action => action.key) },
  { key: 'passport_expiry', label: 'Passport Expiry', actions: ['list', 'reminder'] },
  { key: 'visa_expiry', label: 'Visa Expiry', actions: ['list', 'reminder'] },
  { key: 'skill_assessment', label: 'Skills assessment', actions: ['entry', 'edit', 'delete', 'list', 'reminder'] },
  { key: 'tra', label: 'TRA', actions: ['entry', 'edit', 'delete', 'list', 'reminder'] },
  { key: 'eoi', label: 'EOI', actions: PERMISSION_ACTIONS.map(action => action.key) },
  { key: 'finance', label: 'Finance', actions: ['entry', 'edit', 'delete', 'list', 'payment'] },
  { key: 'vevo', label: 'Vevo', actions: ['list', 'entry'] },
  { key: 'colleges', label: 'Colleges & Courses', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'attendance', label: 'Attendance', actions: ['entry', 'edit', 'list'] },
  { key: 'tasks', label: 'Tasks', actions: ['entry', 'edit', 'delete', 'list', 'reminder'] },
  { key: 'announcements', label: 'Announcements', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'hr', label: 'HR Management', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'agreements', label: 'Agreements', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'documents', label: 'Documents', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'branches', label: 'Branches', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'team', label: 'Users & Team', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'trash', label: 'Trash', actions: ['delete', 'list'] },
  { key: 'activity_logs', label: 'Activity Logs', actions: ['list'] },
];

export const ACCESS_BASE_ROLES = [
  { value: 'BRANCH_ADMIN', label: 'Branch Admin' },
  { value: 'ADMIN', label: 'Branch Admin (Alternate)' },
  { value: 'HR', label: 'HR Manager' },
  { value: 'DIRECTOR', label: 'Director' },
];

export function isMasterAdminUser(user) {
  return user?.role === 'MASTER_ADMIN' || user?.systemRole === 'MASTER_ADMIN';
}

function hasFullCrmAccess(user) {
  return user?.role === 'CEO' || isMasterAdminUser(user);
}

export function hasPermission(user, module, action = 'list') {
  if (!user) return false;
  if (hasFullCrmAccess(user)) return true;

  // Every non-administrator must have a linked role record, even when the
  // role was created for only this one user.
  if (!user.accessRoleId) return false;
  if (!user.permissions || typeof user.permissions !== 'object') return false;
  const modulePermissions = user.permissions[module];
  if (Array.isArray(modulePermissions)) return modulePermissions.includes(action);
  return Boolean(modulePermissions && typeof modulePermissions === 'object' && modulePermissions[action]);
}

export function hasConfiguredAccess(user) {
  if (user?.accessRoleId) return true;
  return Object.values(user?.permissions || {}).some(actions => Array.isArray(actions)
    ? actions.length > 0
    : Boolean(actions && typeof actions === 'object' && Object.values(actions).some(Boolean)));
}

export function pagePermission(pathname, search = '') {
  const path = String(pathname || '/').replace(/\/$/, '') || '/';
  const params = new URLSearchParams(search);
  if (path === '/profile' || path === '/access-control') return null;
  if (path === '/useful-links') return { module: 'useful_links', action: 'list' };
  if (path === '/imp-forms' || path.startsWith('/imp-forms/')) return { module: 'leads', action: 'list' };
  if (path === '/' || path === '/dashboard') return { module: 'dashboard', action: 'list' };
  const leadModule = ['leads', 'admissions', 'skill_assessment', 'tra'].includes(params.get('module'))
    ? params.get('module')
    : params.get('serviceType')?.toUpperCase() === 'TRA' ? 'tra' : 'leads';
  if (path === '/leads/new') return { module: leadModule, action: 'entry' };
  if (path === '/client-leads' || path.startsWith('/client-leads/')) return { module: 'leads', action: 'list' };
  if (path === '/leads/transfer') return { module: 'leads', action: 'edit' };
  if (/^\/leads\/[^/]+\/edit$/.test(path)) return { module: leadModule, action: 'edit' };
  if (path === '/leads' || path.startsWith('/leads/')) {
    return { module: leadModule, action: 'list' };
  }
  if (path === '/admissions' || path.startsWith('/admissions/')) return { module: 'admissions', action: 'list' };
  if (path === '/immigration') return { module: 'immigration', action: 'list' };
  if (path === '/appointments') return { module: 'appointments', action: 'list' };
  if (path === '/client-portal') return { module: 'client_portal', action: 'list' };
  if (path === '/passport-expiry') return { module: 'passport_expiry', action: 'list' };
  if (path === '/visa-expiry') return { module: 'visa_expiry', action: 'list' };
  if (path === '/skill-assessment' || path.startsWith('/skill-assessment/')) return { module: 'skill_assessment', action: 'list' };
  if (path === '/eoi' || path.startsWith('/eoi/')) return { module: 'eoi', action: 'list' };
  if (path === '/finance') return { module: 'finance', action: 'list' };
  if (path === '/vevo') return { module: 'vevo', action: 'list' };
  if (path === '/colleges-courses') return { module: 'colleges', action: 'list' };
  if (path === '/attendance') return { module: 'attendance', action: 'list' };
  if (path === '/tasks') return { module: 'tasks', action: 'list' };
  if (path === '/announcements') return { module: 'announcements', action: 'list' };
  if (path === '/hr') return { module: 'hr', action: 'list' };
  if (path === '/agreements') return { module: 'agreements', action: 'list' };
  if (path === '/branches') return { module: 'branches', action: 'list' };
  if (path === '/directors') return { module: 'team', action: 'list' };
  if (path === '/branch-admins') return { module: 'team', action: 'list' };
  if (path === '/trash') return { module: 'trash', action: 'list' };
  if (path === '/activity-logs') return { module: 'activity_logs', action: 'list' };
  return null;
}

export function getDefaultRouteForUser(user) {
  if (!user) return '/login';
  if (isMasterAdminUser(user)) return '/access-control';
  const routes = [
    ['dashboard', '/dashboard'],
    ['leads', '/leads'],
    ['immigration', '/immigration'],
    ['appointments', '/appointments'],
    ['client_portal', '/client-portal'],
    ['admissions', '/admissions'],
    ['passport_expiry', '/passport-expiry'],
    ['visa_expiry', '/visa-expiry'],
    ['skill_assessment', '/skill-assessment'],
    ['tra', '/leads?serviceType=TRA'],
    ['eoi', '/eoi'],
    ['finance', '/finance'],
    ['vevo', '/vevo'],
    ['colleges', '/colleges-courses'],
    ['attendance', '/attendance'],
    ['tasks', '/tasks'],
    ['announcements', '/announcements'],
    ['hr', '/hr'],
    ['agreements', '/agreements'],
    ['branches', '/branches'],
    ['team', '/directors'],
    ['trash', '/trash'],
    ['activity_logs', '/activity-logs'],
    ['useful_links', '/useful-links'],
  ];
  return routes.find(([module]) => hasPermission(user, module, 'list'))?.[1] || '/profile';
}
