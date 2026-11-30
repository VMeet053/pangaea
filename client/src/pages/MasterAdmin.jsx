import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle, LockKeyhole, Plus, Save, ShieldCheck, Trash2, Users } from 'lucide-react';
import { ACCESS_BASE_ROLES, ACCESS_MODULES, PERMISSION_ACTIONS } from '../lib/accessPermissions';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const emptyPermissions = () => Object.fromEntries(ACCESS_MODULES.map(module => [
  module.key,
  Object.fromEntries(PERMISSION_ACTIONS.map(action => [action.key, false])),
]));

const formatRole = value => ACCESS_BASE_ROLES.find(role => role.value === value)?.label || value || '—';

export default function MasterAdmin() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('roles');
  const [roles, setRoles] = useState([]);
  const [users, setUsers] = useState([]);
  const userPagination = useClientPagination(users, 10, `${activeTab}:${users.length}`);
  const [branches, setBranches] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingRoleId, setEditingRoleId] = useState('');
  const [roleForm, setRoleForm] = useState({ name: '', baseRole: 'BRANCH_ADMIN', permissions: emptyPermissions() });
  const [accountForm, setAccountForm] = useState({ name: '', email: '', password: '', roleId: '', country: '', branchId: '' });
  const [userRoleDrafts, setUserRoleDrafts] = useState({});
  const [userBranchDrafts, setUserBranchDrafts] = useState({});
  const [selectedUser, setSelectedUser] = useState(null);
  const [passwordUser, setPasswordUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [generatedCredentials, setGeneratedCredentials] = useState(null);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [selectedRoleUserId, setSelectedRoleUserId] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [rolesResponse, usersResponse, branchesResponse] = await Promise.all([
        axios.get('/api/access-control/roles'),
        axios.get('/api/access-control/users'),
        axios.get('/api/meta/branches').catch(() => ({ data: [] })),
      ]);
      const nextRoles = Array.isArray(rolesResponse.data) ? rolesResponse.data : [];
      const nextUsers = Array.isArray(usersResponse.data) ? usersResponse.data : [];
      setRoles(nextRoles);
      setUsers(nextUsers);
      setBranches(Array.isArray(branchesResponse.data) ? branchesResponse.data : []);
      setUserRoleDrafts(Object.fromEntries(nextUsers.map(person => [person._id, person.accessRoleId || ''])));
      setUserBranchDrafts(Object.fromEntries(nextUsers.map(person => [person._id, person.branchId || ''])));
      setAccountForm(current => ({
        ...current,
        roleId: current.roleId || nextRoles[0]?._id || '',
      }));
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load access control data.');
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const closeSelectedUser = () => {
    setSelectedUser(null);
    setSelectedAccountId('');
  };

  const availableRoles = useMemo(() => roles.filter(role => role.baseRole !== 'CEO' && role.baseRole !== 'MASTER_ADMIN'), [roles]);
  const selectedRole = availableRoles.find(role => role._id === accountForm.roleId);
  const needsBranch = ['DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'].includes(selectedRole?.baseRole);
  const selectedRoleUser = users.find(person => person._id === selectedRoleUserId);
  const selectedUserDraftRole = availableRoles.find(role => role._id === (userRoleDrafts[selectedRoleUserId] || ''));
  const selectedUserNeedsBranch = ['DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'].includes(selectedUserDraftRole?.baseRole);
  const canManageMasterAdmins = user?.systemRole === 'MASTER_ADMIN';

  const resetRoleForm = () => {
    setEditingRoleId('');
    setRoleForm({ name: '', baseRole: 'BRANCH_ADMIN', permissions: emptyPermissions() });
  };

  const editRole = role => {
    setEditingRoleId(role._id);
    setRoleForm({
      name: role.name || '',
      baseRole: role.baseRole || 'BRANCH_ADMIN',
      permissions: { ...emptyPermissions(), ...(role.permissions || {}) },
    });
    setActiveTab('roles');
  };

  const selectUserRole = useCallback(userId => {
    setSelectedRoleUserId(userId);
    setSelectedAccountId(userId);
    if (!userId) {
      setEditingRoleId('');
      setRoleForm({ name: '', baseRole: 'BRANCH_ADMIN', permissions: emptyPermissions() });
      setActiveTab('roles');
      setNotice('');
      return;
    }
    const person = users.find(item => item._id === userId);
    if (!person) return;

    const assignedRole = roles.find(role => role._id === person.accessRoleId);
    setError('');
    if (!assignedRole) {
      setEditingRoleId('');
      setRoleForm({ name: '', baseRole: 'BRANCH_ADMIN', permissions: emptyPermissions() });
      setNotice(`${person.name || person.email} has no access role yet. Assign one below.`);
      return;
    }

    setEditingRoleId(assignedRole._id);
    setRoleForm({
      name: assignedRole.name || '',
      baseRole: assignedRole.baseRole || 'BRANCH_ADMIN',
      permissions: { ...emptyPermissions(), ...(assignedRole.permissions || {}) },
    });
    setActiveTab('roles');
    setNotice(`Loaded ${assignedRole.name} for ${person.name || person.email}. Saving changes updates every user assigned to this role.`);
  }, [roles, users]);

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab === 'users' || requestedTab === 'roles') setActiveTab(requestedTab);
  }, [searchParams]);

  const setPermission = (moduleKey, actionKey, checked) => {
    setRoleForm(current => ({
      ...current,
      permissions: {
        ...current.permissions,
        [moduleKey]: { ...current.permissions[moduleKey], [actionKey]: checked },
      },
    }));
  };

  const setModulePermissions = (module, checked) => {
    setRoleForm(current => ({
      ...current,
      permissions: {
        ...current.permissions,
        [module.key]: Object.fromEntries(PERMISSION_ACTIONS.map(action => [
          action.key,
          module.actions.includes(action.key) && checked,
        ])),
      },
    }));
  };

  const saveRole = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = { ...roleForm, name: roleForm.name.trim() };
      if (editingRoleId) await axios.put(`/api/access-control/roles/${editingRoleId}`, payload);
      else await axios.post('/api/access-control/roles', payload);
      setNotice(editingRoleId ? 'Role permissions saved and applied to assigned users.' : 'Role created. Assign it to a user to activate access.');
      resetRoleForm();
      await loadData();
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not save this role.');
    } finally {
      setBusy(false);
    }
  };

  const deleteRole = async role => {
    if (role.assignedUsers) return;
    if (!window.confirm(`Delete the ${role.name} role?`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await axios.delete(`/api/access-control/roles/${role._id}`);
      if (editingRoleId === role._id) resetRoleForm();
      setNotice(`${role.name} role deleted.`);
      await loadData();
    } catch (deleteError) {
      setError(deleteError.response?.data?.detail || 'Could not delete this role.');
    } finally {
      setBusy(false);
    }
  };

  const createAccount = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const credentials = { name: accountForm.name.trim(), email: accountForm.email.trim(), password: accountForm.password };
      const response = await axios.post('/api/access-control/users', {
        ...credentials,
        roleId: accountForm.roleId,
        branchId: accountForm.branchId || undefined,
        country: accountForm.country || undefined,
      });
      setGeneratedCredentials({ ...credentials, userId: response.data?.userId || '', roleName: selectedRole?.name || 'Custom role' });
      setNotice('Login created with the selected role permissions.');
      setAccountForm({ name: '', email: '', password: '', roleId: availableRoles[0]?._id || '', country: '', branchId: '' });
      await loadData();
      setShowCreateForm(false);
    } catch (createError) {
      setError(createError.response?.data?.detail || 'Could not create this login.');
    } finally {
      setBusy(false);
    }
  };

  const saveUserRole = async person => {
    const roleId = userRoleDrafts[person._id];
    const branchId = userBranchDrafts[person._id] || '';
    if (!roleId || (roleId === person.accessRoleId && branchId === (person.branchId || ''))) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await axios.patch(`/api/access-control/users/${person._id}`, { roleId, branchId: branchId || undefined });
      setNotice(`${person.name || person.email} now uses ${roles.find(role => role._id === roleId)?.name || 'the selected role'}.`);
      await loadData();
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not assign this role.');
    } finally {
      setBusy(false);
    }
  };

  const toggleUserActive = async person => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await axios.patch(`/api/access-control/users/${person._id}`, { isActive: person.isActive === false });
      setNotice(`${person.name || person.email} account ${person.isActive === false ? 'activated' : 'deactivated'}.`);
      await loadData();
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not update account status.');
    } finally {
      setBusy(false);
    }
  };

  const resetUserPassword = async event => {
    event.preventDefault();
    if (!passwordUser || !newPassword) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await axios.patch(`/api/access-control/users/${passwordUser._id}`, { password: newPassword });
      setNotice(`Password reset for ${passwordUser.email}. The user’s other sessions are signed out.`);
      setPasswordUser(null);
      setNewPassword('');
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not reset this password.');
    } finally {
      setBusy(false);
    }
  };

  const tabs = [
    { id: 'roles', label: 'Roles & permissions', icon: ShieldCheck },
    { id: 'users', label: 'Users & logins', icon: Users },
  ];

  return <div className="mx-auto max-w-7xl space-y-5 pb-10">
    <header className="rounded-2xl bg-slate-900 px-6 py-6 text-white shadow-sm sm:px-8">
      <div className="flex items-start gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-emerald-500/20 text-emerald-300"><LockKeyhole size={24} /></span>
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">Master Admin</p><h1 className="mt-1 text-2xl font-bold">Access Control</h1><p className="mt-2 max-w-3xl text-sm text-slate-300">Create role templates, choose module actions, and issue separate logins. The existing CEO account stays unchanged.</p></div>
      </div>
    </header>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><AlertCircle size={18} className="mt-0.5 shrink-0" />{error}</div>}
    {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"><CheckCircle size={18} className="mt-0.5 shrink-0" />{notice}</div>}

    <nav className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm" aria-label="Access control sections">
      {tabs.map(tab => { const Icon = tab.icon; return <button key={tab.id} type="button" onClick={() => { setActiveTab(tab.id); setSearchParams({ tab: tab.id }, { replace: true }); }} className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold ${activeTab === tab.id ? 'bg-emerald-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}><Icon size={16} />{tab.label}</button>; })}
    </nav>

    {activeTab === 'roles' && <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <form onSubmit={saveRole} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold text-slate-900">{editingRoleId ? 'Edit role access' : 'Create role'}</h2><p className="mt-1 text-sm text-slate-500">Each check grants the matching action for that module.</p></div>
          {editingRoleId && <button type="button" onClick={resetRoleForm} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">New role</button>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Role name</span><input required minLength={2} maxLength={60} value={roleForm.name} onChange={event => setRoleForm(current => ({ ...current, name: event.target.value }))} placeholder="e.g. Admissions Officer" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" /></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Data scope / base role</span><select value={roleForm.baseRole} onChange={event => setRoleForm(current => ({ ...current, baseRole: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-600">{ACCESS_BASE_ROLES.map(role => <option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-[760px] w-full border-collapse text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr><th className="px-4 py-3 text-left">Module / option</th>{PERMISSION_ACTIONS.map(action => <th key={action.key} className="px-2 py-3 text-center">{action.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {ACCESS_MODULES.map(module => {
                const selectedCount = module.actions.filter(action => roleForm.permissions[module.key]?.[action]).length;
                const allSelected = selectedCount === module.actions.length;
                return <tr key={module.key} className="hover:bg-slate-50/70">
                  <th className="whitespace-nowrap px-4 py-2.5 text-left font-semibold text-slate-800"><label className="inline-flex cursor-pointer items-center gap-2"><input type="checkbox" aria-label={`Select all ${module.label} permissions`} checked={allSelected} onChange={event => setModulePermissions(module, event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600" />{module.label}</label></th>
                  {PERMISSION_ACTIONS.map(action => <td key={action.key} className="px-2 py-2.5 text-center"><input type="checkbox" aria-label={`${module.label} ${action.label}`} checked={Boolean(roleForm.permissions[module.key]?.[action.key])} disabled={!module.actions.includes(action.key)} onChange={event => setPermission(module.key, action.key, event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 disabled:cursor-not-allowed disabled:opacity-20" /></td>)}
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end"><button type="submit" disabled={busy || !roleForm.name.trim()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"><Save size={16} />{busy ? 'Saving…' : editingRoleId ? 'Save role' : 'Create role'}</button></div>
      </form>

      <aside className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="space-y-3 border-b border-slate-100 pb-4">
          <label className="block space-y-1.5 text-sm font-medium text-slate-700"><span>Select user</span><select value={selectedRoleUserId} onChange={event => selectUserRole(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">Choose a user</option>{users.map(person => <option key={person._id} value={person._id}>{person.name || 'Unnamed user'} · {person.roleName || person.role}</option>)}</select></label>
          {selectedRoleUser && (['CEO', 'MASTER_ADMIN'].includes(selectedRoleUser.role)
            ? <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">This system administrator keeps full access and cannot be assigned a custom role.</p>
            : <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <label className="block space-y-1.5 text-sm font-medium text-slate-700"><span>Assigned role</span><select value={userRoleDrafts[selectedRoleUser._id] || ''} onChange={event => setUserRoleDrafts(current => ({ ...current, [selectedRoleUser._id]: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">Choose a role</option>{availableRoles.map(role => <option key={role._id} value={role._id}>{role.name} · {formatRole(role.baseRole)}</option>)}</select></label>
              {selectedUserNeedsBranch && <label className="block space-y-1.5 text-sm font-medium text-slate-700"><span>Assigned branch</span><select value={userBranchDrafts[selectedRoleUser._id] || ''} onChange={event => setUserBranchDrafts(current => ({ ...current, [selectedRoleUser._id]: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">Choose a branch</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}{branch.country ? ` · ${branch.country}` : ''}</option>)}</select></label>}
              <button type="button" onClick={() => saveUserRole(selectedRoleUser)} disabled={busy || selectedRoleUser._id === (user?._id || user?.id) || !userRoleDrafts[selectedRoleUser._id] || (selectedUserNeedsBranch && !userBranchDrafts[selectedRoleUser._id]) || (userRoleDrafts[selectedRoleUser._id] === selectedRoleUser.accessRoleId && (userBranchDrafts[selectedRoleUser._id] || '') === (selectedRoleUser.branchId || ''))} className="w-full rounded-lg bg-emerald-800 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50">Save assigned role</button>
            </div>)}
          <p className="text-xs text-slate-500">Selecting a user loads their role in the editor. Changing that user’s assigned role updates their next requests and visible modules.</p>
        </div>
        <div><h2 className="font-bold text-slate-900">Saved roles</h2><p className="mt-1 text-xs text-slate-500">Changing a role updates access for all assigned users.</p></div>
        {roles.length ? roles.map(role => <div key={role._id} className={`rounded-lg border p-3 ${editingRoleId === role._id ? 'border-emerald-400 bg-emerald-50/50' : 'border-slate-200'}`}>
          <div className="flex items-start justify-between gap-2"><button type="button" onClick={() => editRole(role)} className="min-w-0 text-left"><span className="block truncate text-sm font-semibold text-slate-900">{role.name}</span><span className="mt-1 block text-xs text-slate-500">{formatRole(role.baseRole)} · {role.assignedUsers || 0} user(s)</span></button><button type="button" onClick={() => deleteRole(role)} disabled={busy || Boolean(role.assignedUsers)} title={role.assignedUsers ? 'Reassign users before deleting' : 'Delete role'} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-30"><Trash2 size={15} /></button></div>
        </div>) : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No custom roles yet.</p>}
      </aside>
    </div>}

    {activeTab === 'users' && showCreateForm && <form onSubmit={createAccount} className="max-w-3xl space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Create login</h2><p className="mt-1 text-sm text-slate-500">Set the employee's email and password, then assign one saved access role.</p></div><button type="button" onClick={() => setShowCreateForm(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Cancel</button></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Full name</span><input required value={accountForm.name} onChange={event => setAccountForm(current => ({ ...current, name: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
        <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Login email</span><input required type="email" value={accountForm.email} onChange={event => setAccountForm(current => ({ ...current, email: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
        <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Password</span><input required type="password" minLength={8} value={accountForm.password} onChange={event => setAccountForm(current => ({ ...current, password: event.target.value }))} autoComplete="new-password" className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /><span className="block text-xs font-normal text-slate-500">At least 8 characters, with an uppercase letter and a number.</span></label>
        <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Role name</span><select required value={accountForm.roleId} onChange={event => setAccountForm(current => ({ ...current, roleId: event.target.value, branchId: '', country: '' }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">{availableRoles.length ? 'Choose a role' : 'No saved roles yet'}</option>{availableRoles.map(role => <option key={role._id} value={role._id}>{role.name} · {formatRole(role.baseRole)}</option>)}</select></label>
        {needsBranch && <label className="space-y-1.5 text-sm font-medium text-slate-700 sm:col-span-2"><span>Branch</span><select required value={accountForm.branchId} onChange={event => { const branch = branches.find(item => item._id === event.target.value); setAccountForm(current => ({ ...current, branchId: event.target.value, country: branch?.country || current.country })); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">Choose a branch</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}{branch.country ? ` · ${branch.country}` : ''}</option>)}</select></label>}
        {selectedRole?.baseRole === 'HR' && <label className="space-y-1.5 text-sm font-medium text-slate-700 sm:col-span-2"><span>Country (optional)</span><input value={accountForm.country} onChange={event => setAccountForm(current => ({ ...current, country: event.target.value }))} placeholder="Leave blank for global HR scope" className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>}
      </div>
      {!availableRoles.length && <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">Create a role in Roles & permissions before adding a login. Every staff login must have a saved access role.</p>}
      <div className="flex justify-end"><button type="submit" disabled={busy || !accountForm.roleId} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"><Plus size={16} />{busy ? 'Creating…' : 'Create login'}</button></div>
    </form>}

    {activeTab === 'users' && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="font-bold text-slate-900">User accounts</h2><p className="mt-1 text-sm text-slate-500">All logins and assigned roles.</p></div><div className="flex w-full flex-wrap items-end gap-3 sm:w-auto"><label className="min-w-56 flex-1 space-y-1 text-sm font-medium text-slate-700"><span>Select user</span><select value={selectedAccountId} onChange={event => { const nextId = event.target.value; setSelectedAccountId(nextId); setSelectedUser(users.find(item => item._id === nextId) || null); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">Choose a user</option>{users.map(person => <option key={person._id} value={person._id}>{person.name || 'Unnamed user'} · {person.roleName || person.role}</option>)}</select></label><button type="button" onClick={() => setShowCreateForm(value => !value)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"><Plus size={16} />Create login</button></div></div>
      <div className="overflow-x-auto"><table className="min-w-[900px] w-full border-collapse text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr><th className="px-5 py-3">User</th><th className="px-5 py-3">Login ID</th><th className="px-5 py-3">System role</th><th className="px-5 py-3">Access role</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{userPagination.pageItems.map(person => {
        const isSystemAdmin = ['CEO', 'MASTER_ADMIN'].includes(person.role);
        const canManageAccount = !isSystemAdmin || (canManageMasterAdmins && person.role === 'MASTER_ADMIN');
        const draftRole = userRoleDrafts[person._id] || '';
        const draftRoleDetails = availableRoles.find(role => role._id === draftRole);
        const needsBranchScope = ['DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'].includes(draftRoleDetails?.baseRole);
        return <tr key={person._id} onClick={() => { setSelectedAccountId(person._id); setSelectedUser(person); }} className="cursor-pointer hover:bg-slate-50">
          <td className="px-5 py-3.5 font-semibold text-slate-900">{person.name || 'Unnamed user'}</td>
          <td className="px-5 py-3.5 text-slate-700">{person.email}</td>
          <td className="px-5 py-3.5 text-slate-600">{person.roleName || person.role}</td>
          <td className="px-5 py-3.5">{isSystemAdmin ? <span className="text-sm text-slate-500">Full access</span> : <div className="flex min-w-48 flex-col gap-2"><select value={draftRole} onClick={event => event.stopPropagation()} onChange={event => setUserRoleDrafts(current => ({ ...current, [person._id]: event.target.value }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">Unassigned</option>{availableRoles.map(role => <option key={role._id} value={role._id}>{role.name}</option>)}</select>{needsBranchScope && <select value={userBranchDrafts[person._id] || ''} onClick={event => event.stopPropagation()} onChange={event => setUserBranchDrafts(current => ({ ...current, [person._id]: event.target.value }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" aria-label={`Branch for ${person.name || person.email}`}><option value="">Choose a branch</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}{branch.country ? ` · ${branch.country}` : ''}</option>)}</select>}</div>}</td>
          <td className="px-5 py-3.5"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${person.isActive === false ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{person.isActive === false ? 'Disabled' : 'Active'}</span></td>
          <td className="px-5 py-3.5 text-right">{canManageAccount && <div className="inline-flex gap-2" onClick={event => event.stopPropagation()}>{!isSystemAdmin && <button type="button" onClick={() => saveUserRole(person)} disabled={busy || !draftRole || (needsBranchScope && !userBranchDrafts[person._id]) || (draftRole === person.accessRoleId && (userBranchDrafts[person._id] || '') === (person.branchId || ''))} className="rounded-lg border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-40">Save role</button>}<button type="button" onClick={() => { setPasswordUser(person); setNewPassword(''); }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">Reset password</button><button type="button" onClick={() => toggleUserActive(person)} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40">{person.isActive === false ? 'Activate' : 'Disable'}</button></div>}</td>
        </tr>;
      })}{!users.length && <tr><td colSpan="6" className="px-5 py-10 text-center text-slate-500">No user accounts found.</td></tr>}</tbody></table></div>
      <PaginationControls {...userPagination} onPageChange={userPagination.setPage} loading={busy} />
    </section>}

    {generatedCredentials && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setGeneratedCredentials(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="created-login-title" className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><h2 id="created-login-title" className="text-lg font-bold text-slate-900">Login created</h2><p className="mt-1 text-sm text-slate-500">Share these credentials securely. The password will not be shown again.</p></div><button type="button" onClick={() => setGeneratedCredentials(null)} aria-label="Close" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">×</button></div><dl className="mt-5 space-y-3 rounded-lg bg-slate-50 p-4 text-sm"><div><dt className="text-xs font-semibold uppercase text-slate-500">Name / role</dt><dd className="mt-1 font-semibold text-slate-900">{generatedCredentials.name} · {generatedCredentials.roleName}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-500">Login ID</dt><dd className="mt-1 font-mono text-slate-900">{generatedCredentials.email}</dd></div>{generatedCredentials.userId && <div><dt className="text-xs font-semibold uppercase text-slate-500">Account ID</dt><dd className="mt-1 break-all font-mono text-slate-700">{generatedCredentials.userId}</dd></div>}<div><dt className="text-xs font-semibold uppercase text-slate-500">Initial password</dt><dd className="mt-1 font-mono text-slate-900">{generatedCredentials.password}</dd></div></dl><div className="mt-5 flex justify-end"><button type="button" onClick={() => setGeneratedCredentials(null)} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">Done</button></div></section>
    </div>}

    {selectedUser && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-3" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) closeSelectedUser(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="user-access-title" className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"><header className="flex items-start justify-between border-b border-slate-200 px-5 py-4"><div><h2 id="user-access-title" className="text-lg font-bold text-slate-900">{selectedUser.name || 'User access'}</h2><p className="mt-1 text-sm text-slate-500">Login ID: {selectedUser.email} · {selectedUser.roleName || selectedUser.role}</p></div><button type="button" onClick={closeSelectedUser} aria-label="Close" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">×</button></header><div className="overflow-auto p-5"><div className="mb-4 grid gap-3 text-sm sm:grid-cols-3"><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-500">Account ID</p><p className="mt-1 break-all font-mono text-slate-800">{selectedUser._id}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-500">Assigned role</p><p className="mt-1 font-semibold text-slate-800">{selectedUser.roleName || selectedUser.role}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-500">Scope</p><p className="mt-1 font-semibold text-slate-800">{branches.find(branch => branch._id === selectedUser.branchId)?.name || selectedUser.country || 'Global'}</p></div></div><h3 className="mb-2 font-bold text-slate-900">Assigned module access</h3><div className="overflow-x-auto rounded-lg border border-slate-200"><table className="min-w-[760px] w-full border-collapse text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr><th className="px-4 py-3 text-left">Module / option</th>{PERMISSION_ACTIONS.map(action => <th key={action.key} className="px-2 py-3">{action.label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{ACCESS_MODULES.map(module => <tr key={module.key}><th className="px-4 py-2.5 text-left font-medium text-slate-700">{module.label}</th>{PERMISSION_ACTIONS.map(action => <td key={action.key} className="px-2 py-2.5 text-center">{selectedUser.role === 'CEO' || selectedUser.role === 'MASTER_ADMIN' || Boolean(selectedUser.permissions?.[module.key]?.[action.key]) ? <span className="font-bold text-emerald-700">✓</span> : <span className="text-slate-300">—</span>}</td>)}</tr>)}</tbody></table></div><p className="mt-3 text-xs text-slate-500">Only granted actions are available to the selected user. Passwords are stored as hashes and can’t be viewed; use Reset password to set a new one.</p></div></section>
    </div>}

    {passwordUser && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPasswordUser(null); }}><form onSubmit={resetUserPassword} role="dialog" aria-modal="true" aria-labelledby="reset-password-title" className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl"><h2 id="reset-password-title" className="text-lg font-bold text-slate-900">Reset password</h2><p className="mt-1 text-sm text-slate-500">Set a new password for {passwordUser.email}. This signs out their current sessions.</p><label className="mt-4 block space-y-1.5 text-sm font-medium text-slate-700"><span>New password</span><input required type="password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} autoComplete="new-password" className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /><span className="text-xs font-normal text-slate-500">At least 8 characters, with an uppercase letter and a number.</span></label><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setPasswordUser(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button type="submit" disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Set password</button></div></form></div>}
  </div>;
}
