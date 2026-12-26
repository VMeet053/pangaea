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
  { key: 'chat', label: 'Chat', actions: ['list'] },
  { key: 'executive', label: 'Company Tree', actions: ['entry', 'list'] },
  { key: 'leads', label: 'Leads', actions: PERMISSION_ACTIONS.map(action => action.key) },
  { key: 'immigration', label: 'Immigration Pipeline', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'appointments', label: 'Appointments', actions: ['entry', 'edit', 'delete', 'list', 'reminder'] },
  { key: 'client_portal', label: 'Client Portal', actions: ['entry', 'edit', 'list'] },
  { key: 'useful_links', label: 'Useful Links', actions: ['list'] },
  { key: 'imp_forms', label: 'IMP FORMS', actions: ['entry', 'edit', 'list'] },
  { key: 'admissions', label: 'Admissions', actions: PERMISSION_ACTIONS.map(action => action.key) },
  { key: 'passport_expiry', label: 'Passport Expiry', actions: ['list', 'reminder'] },
  { key: 'visa_expiry', label: 'Visa Expiry', actions: ['list', 'reminder'] },
  { key: 'skill_assessment', label: 'Skills assessment', actions: ['entry', 'edit', 'delete', 'list', 'reminder'] },
  { key: 'tra', label: 'TRA', actions: ['entry', 'edit', 'delete', 'list', 'reminder'] },
  { key: 'eoi', label: 'EOI', actions: PERMISSION_ACTIONS.map(action => action.key) },
  { key: 'finance', label: 'Finance', actions: ['entry', 'edit', 'delete', 'list', 'payment'] },
  { key: 'vevo', label: 'Vevo', actions: ['list', 'entry'] },
  { key: 'colleges', label: 'Colleges & Courses', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'eligibility_check', label: 'Eligibility Check', actions: ['list'] },
  { key: 'attendance', label: 'Attendance', actions: ['entry', 'edit', 'list'] },
  { key: 'tasks', label: 'Tasks', actions: ['entry', 'edit', 'delete', 'list', 'reminder'] },
  { key: 'announcements', label: 'Announcements', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'hr', label: 'HR Management', actions: ['entry', 'edit', 'delete', 'list'] },
  { key: 'agreements', label: 'Agreements', actions: ['entry', 'edit', 'delete', 'list', 'payment'] },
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

  // Existing accounts keep role-based access until an access role is assigned.
  if (!user.accessRoleId) return true;
  if (!user.permissions || typeof user.permissions !== 'object') return false;
  const modulePermissions = user.permissions[module];
  if (Array.isArray(modulePermissions)) return modulePermissions.includes(action);
  return Boolean(modulePermissions && typeof modulePermissions === 'object' && modulePermissions[action]);
}

export function pagePermission(pathname, search = '') {
  const path = String(pathname || '/').replace(/\/$/, '') || '/';
  const params = new URLSearchParams(search);
  if (path === '/profile' || path === '/access-control') return null;
  if (path === '/chat') return { module: 'chat', action: 'list' };
  if (path === '/executive') return { module: 'executive', action: 'list' };
  if (path === '/create-account') return { module: 'team', action: 'entry' };
  if (path === '/' || path === '/dashboard') return { module: 'dashboard', action: 'list' };
  const leadModule = ['leads', 'admissions', 'skill_assessment', 'tra'].includes(params.get('module'))
    ? params.get('module')
    : params.get('serviceType')?.toUpperCase() === 'TRA' ? 'tra' : 'leads';
  if (path === '/leads/new') return { module: leadModule, action: 'entry' };
  if (path === '/client-leads/quick') return { module: 'leads', action: 'entry' };
  if (path === '/client-leads/quick/list') return { module: 'leads', action: 'list' };
  if (path === '/client-leads' || path.startsWith('/client-leads/')) return { module: 'leads', action: 'list' };
  if (path === '/leads/transfer') return { module: 'leads', action: 'edit' };
  if (path === '/tra' || path.startsWith('/tra/')) return { module: 'tra', action: 'list' };
  if (/^\/leads\/[^/]+\/edit$/.test(path)) {
    return { module: leadModule, action: params.has('serviceIndex') ? 'list' : 'edit' };
  }
  if (path === '/leads' || path.startsWith('/leads/')) {
    return { module: leadModule, action: 'list' };
  }
  if (path === '/admissions' || path.startsWith('/admissions/')) return { module: 'admissions', action: 'list' };
  if (path === '/immigration') return { module: 'immigration', action: 'list' };
  if (path === '/appointments') return { module: 'appointments', action: 'list' };
  if (path === '/client-portal') return { module: 'client_portal', action: 'list' };
  if (path === '/useful-links') return { module: 'useful_links', action: 'list' };
  if (path === '/imp-forms' || path.startsWith('/imp-forms/')) return { module: 'imp_forms', action: 'list' };
  if (path === '/passport-expiry') return { module: 'passport_expiry', action: 'list' };
  if (path === '/visa-expiry') return { module: 'visa_expiry', action: 'list' };
  if (path === '/skill-assessment' || path.startsWith('/skill-assessment/')) return { module: 'skill_assessment', action: 'list' };
  if (path === '/eoi' || path.startsWith('/eoi/')) return { module: 'eoi', action: 'list' };
  if (path === '/finance' || path.startsWith('/finance/')) return { module: 'finance', action: 'list' };
  if (path === '/eligibility-check' || path.startsWith('/eligibility-check/')) return { module: 'eligibility_check', action: 'list' };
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
