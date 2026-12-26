import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle, LockKeyhole, Pencil, Plus, Save, ShieldCheck, Trash2, Users } from 'lucide-react';
import { ACCESS_BASE_ROLES, ACCESS_MODULES, PERMISSION_ACTIONS } from '../lib/accessPermissions';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const emptyPermissions = () => Object.fromEntries(ACCESS_MODULES.map(module => [
  module.key,
  Object.fromEntries(PERMISSION_ACTIONS.map(action => [action.key, false])),
]));

const formatRole = value => ACCESS_BASE_ROLES.find(role => role.value === value)?.label || value || '—';
const FULL_ACCESS_ROLE_ID = '__full_access_master_admin__';

function BranchPicker({ branches, selectedIds = [], onChange, required = false, label = 'Branches', compact = false }) {
  const selected = new Set((selectedIds || []).map(String));
  const selectedNames = branches.filter(branch => selected.has(String(branch._id))).map(branch => branch.name);
  return <fieldset className="min-w-0 space-y-2">
    <legend className="text-sm font-medium text-slate-700">{label}{required && <span className="ml-1 text-red-600">*</span>}</legend>
    <p className="text-xs text-slate-500">{selectedNames.length ? selectedNames.join(', ') : 'Select one or more branches'}</p>
    <div className={`max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 ${compact ? 'min-w-52' : ''}`}>
      {branches.length ? branches.map(branch => <label key={branch._id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
        <input type="checkbox" checked={selected.has(String(branch._id))} onChange={event => {
          const next = new Set(selected);
          if (event.target.checked) next.add(String(branch._id));
          else next.delete(String(branch._id));
          onChange([...next]);
        }} className="h-4 w-4 rounded border-slate-300 accent-emerald-700" />
        <span className="min-w-0"><span className="block truncate">{branch.name}</span>{branch.country && <span className="block text-xs text-slate-500">{branch.country}</span>}</span>
      </label>) : <p className="px-2 py-2 text-sm text-slate-500">No branches available.</p>}
    </div>
    {required && !selected.size && <p className="text-xs text-amber-700">Choose at least one branch for this role.</p>}
  </fieldset>;
}

export default function MasterAdmin() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('roles');
  const [roles, setRoles] = useState([]);
  const [users, setUsers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editorMode, setEditorMode] = useState('user');
  const [editingRoleId, setEditingRoleId] = useState('');
  const [roleForm, setRoleForm] = useState({ name: '', baseRole: 'BRANCH_ADMIN', permissions: emptyPermissions() });
  const [accountForm, setAccountForm] = useState({ name: '', email: '', password: '', roleId: '', country: '', branchId: '', branchIds: [], masterAdmin: false });
  const [userRoleDrafts, setUserRoleDrafts] = useState({});
  const [userBranchDrafts, setUserBranchDrafts] = useState({});
  const [selectedUser, setSelectedUser] = useState(null);
  const [editingAccount, setEditingAccount] = useState(null);
  const [editAccountForm, setEditAccountForm] = useState({ name: '', email: '' });
  const [passwordUser, setPasswordUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [generatedCredentials, setGeneratedCredentials] = useState(null);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [selectedRoleUserId, setSelectedRoleUserId] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [returnToCreateLogin, setReturnToCreateLogin] = useState(false);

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
      setUserBranchDrafts(Object.fromEntries(nextUsers.map(person => [person._id, (person.branchIds?.length ? person.branchIds : person.branchId ? [person.branchId] : []).map(String)])));
      setAccountForm(current => ({
        ...current,
        roleId: current.roleId || nextRoles[0]?._id || '',
      }));
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load access control data.');
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const refreshBranches = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/meta/branches');
      setBranches(Array.isArray(data) ? data : []);
    } catch {
      // Keep the current branch options if a background refresh is unavailable.
    }
  }, []);

  useEffect(() => {
    window.addEventListener('focus', refreshBranches);
    return () => window.removeEventListener('focus', refreshBranches);
  }, [refreshBranches]);

  const closeSelectedUser = () => {
    setSelectedUser(null);
    setSelectedAccountId('');
  };

  const availableRoles = useMemo(() => roles.filter(role => !role.ownerUserId && !String(role.name || '').toLowerCase().includes('individual access') && role.baseRole !== 'CEO' && role.baseRole !== 'MASTER_ADMIN'), [roles]);
  const selectedRole = availableRoles.find(role => role._id === accountForm.roleId);
  const editingBuiltinRole = roles.some(role => role._id === editingRoleId && role.isBuiltin);
  const selectedRoleUser = users.find(person => person._id === selectedRoleUserId);
  const usersForIndividualAccess = users.filter(person => person.role !== 'MASTER_ADMIN' && person.systemRole !== 'MASTER_ADMIN');
  const needsBranch = !accountForm.masterAdmin && accountForm.roleId !== FULL_ACCESS_ROLE_ID && Boolean(selectedRole);
  const canCreateMasterAdmin = user?.systemRole === 'MASTER_ADMIN';
  const canManageMasterAdmins = user?.systemRole === 'MASTER_ADMIN';
  const rolePagination = useClientPagination(availableRoles, 10);
  const userPagination = useClientPagination(users, 10);

  const resetRoleForm = () => {
    setEditingRoleId('');
    setRoleForm({ name: '', baseRole: 'BRANCH_ADMIN', permissions: emptyPermissions() });
  };

  const editRole = role => {
    setEditorMode('template');
    setSelectedRoleUserId('');
    setNotice('');
    setError('');
    setEditingRoleId(role._id);
    setRoleForm({
      name: role.name || '',
      baseRole: role.baseRole || 'BRANCH_ADMIN',
      permissions: { ...emptyPermissions(), ...(role.permissions || {}) },
    });
    setActiveTab('roles');
  };

  const selectUserRole = useCallback(userId => {
    setEditorMode('user');
    setSelectedRoleUserId(userId);
    setEditingRoleId('');
    if (!userId) {
      setRoleForm({ name: '', baseRole: 'BRANCH_ADMIN', permissions: emptyPermissions() });
      setActiveTab('roles');
      setNotice('');
      return;
    }
    const person = users.find(item => item._id === userId);
    if (!person) return;

    const assignedRole = roles.find(role => role._id === person.accessRoleId);
    setError('');
    const permissions = person.permissions && typeof person.permissions === 'object'
      ? person.permissions
      : assignedRole?.permissions || {};
    const individualPermissions = { ...emptyPermissions(), ...permissions };
    if (person.role === 'CEO' || person.systemRole === 'CEO') {
      individualPermissions.executive = { ...individualPermissions.executive, entry: true };
    }
    setRoleForm({
      name: '',
      baseRole: person.role || assignedRole?.baseRole || 'BRANCH_ADMIN',
      permissions: individualPermissions,
    });
    setActiveTab('roles');
    setNotice(`Loaded access for ${person.name || person.email}. Saving applies only to this user's login.`);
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
      if (editorMode === 'user') {
        if (!selectedRoleUserId) throw new Error('Choose a user before saving permissions.');
        const person = users.find(item => item._id === selectedRoleUserId);
        await axios.patch(`/api/access-control/users/${selectedRoleUserId}/permissions`, {
          permissions: roleForm.permissions,
        });
        setNotice(`Permissions saved for ${person?.name || person?.email || 'the selected user'}. Only this login receives the selected access.`);
        await loadData();
        return;
      }

      const payload = { ...roleForm, name: roleForm.name.trim() };
      const creatingForLogin = returnToCreateLogin && !editingRoleId;
      const response = editingRoleId
        ? await axios.put(`/api/access-control/roles/${editingRoleId}`, payload)
        : await axios.post('/api/access-control/roles', payload);
      const createdRole = response.data;
      if (creatingForLogin && createdRole?._id) {
        setAccountForm(current => ({ ...current, roleId: createdRole._id, masterAdmin: false, branchId: '', branchIds: [], country: '' }));
        setShowCreateForm(true);
        setReturnToCreateLogin(false);
        setActiveTab('users');
        setSearchParams({ tab: 'users' }, { replace: true });
        setNotice(`${createdRole.name} role created and selected for the new login.`);
      } else {
        setNotice(editingRoleId ? 'Role permissions saved and applied to assigned users.' : 'Role created. Assign it to a user to activate access.');
      }
      resetRoleForm();
      await loadData();
    } catch (saveError) {
      setError(saveError.response?.data?.detail || saveError.message || 'Could not save access settings.');
    } finally {
      setBusy(false);
    }
  };

  const startCreateRoleForLogin = () => {
    setReturnToCreateLogin(true);
    setError('');
    setNotice('Create and save the role; it will then be selected in the login form.');
    setEditorMode('template');
    setSelectedRoleUserId('');
    resetRoleForm();
    setActiveTab('roles');
    setSearchParams({ tab: 'roles' }, { replace: true });
  };

  const deleteUser = async person => {
    if (person._id === String(user?._id || user?.id || '') || person.role === 'CEO' || person.systemRole === 'CEO') return;
    const label = person.name || person.email;
    if (!window.confirm(`Permanently delete ${label}'s login? Their lead and CRM records will remain.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await axios.delete(`/api/access-control/users/${person._id}`);
      if (selectedUser?._id === person._id) closeSelectedUser();
      if (selectedAccountId === person._id) setSelectedAccountId('');
      await loadData();
      setNotice(`${label}'s login was deleted. Their CRM records remain.`);
    } catch (deleteError) {
      setError(deleteError.response?.data?.detail || 'Could not delete this login.');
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
    const creatingFullAccess = accountForm.masterAdmin || accountForm.roleId === FULL_ACCESS_ROLE_ID;
    if (!creatingFullAccess && needsBranch && !accountForm.branchIds.length) {
      setError('Choose at least one branch for this role.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const credentials = { name: accountForm.name.trim(), email: accountForm.email.trim(), password: accountForm.password };
      const response = await axios.post('/api/access-control/users', {
        ...credentials,
        roleId: creatingFullAccess ? undefined : accountForm.roleId,
        branchIds: creatingFullAccess ? [] : accountForm.branchIds,
        country: creatingFullAccess ? undefined : accountForm.country || undefined,
        masterAdmin: creatingFullAccess,
      });
      setGeneratedCredentials({ ...credentials, userId: response.data?.userId || '', roleName: creatingFullAccess ? 'CEO · Full CRM access' : selectedRole?.name || 'Custom role' });
      setNotice(creatingFullAccess ? 'Separate full-access login created. The existing CEO account is unchanged.' : 'Login created with the selected role and branch access.');
      setAccountForm({ name: '', email: '', password: '', roleId: availableRoles[0]?._id || '', country: '', branchId: '', branchIds: [], masterAdmin: false });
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
    const branchIds = userBranchDrafts[person._id] || [];
    if (!roleId) return;
    const currentBranchIds = (person.branchIds?.length ? person.branchIds : person.branchId ? [person.branchId] : []).map(String).sort();
    const nextBranchIds = branchIds.map(String).sort();
    const branchesUnchanged = currentBranchIds.length === nextBranchIds.length && currentBranchIds.every((value, index) => value === nextBranchIds[index]);
    if (roleId === person.accessRoleId && branchesUnchanged) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await axios.patch(`/api/access-control/users/${person._id}`, { roleId, branchIds });
      const branchNames = branches.filter(branch => branchIds.includes(String(branch._id))).map(branch => branch.name);
      setNotice(`${person.name || person.email} now uses ${roles.find(role => role._id === roleId)?.name || 'the selected role'}${branchNames.length ? ` for ${branchNames.join(', ')}` : ''}.`);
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

  const saveAccountDetails = async event => {
    event.preventDefault();
    if (!editingAccount) return;
    const name = editAccountForm.name.trim();
    const email = editAccountForm.email.trim();
    if (name.length < 2 || !email) {
      setError('Enter a name and login email.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await axios.patch(`/api/access-control/users/${editingAccount._id}`, { name, email });
      setNotice(`${name}'s account details were updated.`);
      setEditingAccount(null);
      await loadData();
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not update account details.');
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
    <header className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><LockKeyhole size={22} /></span>
      <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Master Admin</p><h1 className="mt-0.5 text-2xl font-bold text-slate-900">Access Control</h1><p className="mt-1 max-w-3xl text-sm text-slate-600">Choose one user and grant only the modules and actions needed for that login. The existing CEO account stays unchanged.</p></div>
    </header>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><AlertCircle size={18} className="mt-0.5 shrink-0" />{error}</div>}
    {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"><CheckCircle size={18} className="mt-0.5 shrink-0" />{notice}</div>}

    <nav className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm" aria-label="Access control sections">
      {tabs.map(tab => { const Icon = tab.icon; return <button key={tab.id} type="button" onClick={() => { if (tab.id !== 'roles') setReturnToCreateLogin(false); setActiveTab(tab.id); setSearchParams({ tab: tab.id }, { replace: true }); }} className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold ${activeTab === tab.id ? 'bg-emerald-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}><Icon size={16} />{tab.label}</button>; })}
    </nav>

    {activeTab === 'roles' && <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <form onSubmit={saveRole} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold text-slate-900">{editorMode === 'user' ? 'Set individual user access' : editingRoleId ? 'Edit shared role template' : 'Create shared role template'}</h2><p className="mt-1 text-sm text-slate-500">{returnToCreateLogin ? 'Set permissions for the new role. It will be assigned in the login form after saving.' : editorMode === 'user' ? 'Select a login, then choose exactly which modules and actions it can use.' : 'Changes to a shared template affect every login assigned to it.'}</p></div>
          <button type="button" onClick={() => {
            if (editorMode === 'user') {
              setEditorMode('template');
              setSelectedRoleUserId('');
              resetRoleForm();
            } else {
              setEditorMode('user');
              resetRoleForm();
            }
          }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">{editorMode === 'user' ? 'Create role template' : 'Set user permissions'}</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {editorMode === 'user' ? <>
            <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Select user</span><select value={selectedRoleUserId} onChange={event => selectUserRole(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"><option value="">{usersForIndividualAccess.length ? 'Choose a user' : 'No user accounts available'}</option>{usersForIndividualAccess.map(person => <option key={person._id} value={person._id}>{person.name || 'Unnamed user'} · {person.email}{person.isActive === false ? ' · Disabled' : ''}</option>)}</select></label>
            <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Main role</span><input readOnly value={selectedRoleUser ? selectedRoleUser.accessRoleName || selectedRoleUser.roleName || formatRole(selectedRoleUser.role) : 'Select a user first'} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-600 outline-none" /></label>
          </> : <>
            <label className="space-y-1.5 text-sm font-medium text-slate-700 sm:col-span-2"><span>Main role name</span><input required minLength={2} maxLength={60} readOnly={editingBuiltinRole} value={roleForm.name} onChange={event => setRoleForm(current => ({ ...current, name: event.target.value }))} placeholder="e.g. Admissions Officer" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 read-only:bg-slate-50" /><span className="block text-xs font-normal text-slate-500">This is the role name shown when assigning access to a login.</span></label>
          </>}
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-[760px] w-full border-collapse text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr><th className="px-4 py-3 text-left">Module / option</th>{PERMISSION_ACTIONS.map(action => <th key={action.key} className="px-2 py-3 text-center">{action.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {ACCESS_MODULES.map(module => {
                const selectedCount = module.actions.filter(action => roleForm.permissions[module.key]?.[action]).length;
                const allSelected = selectedCount === module.actions.length;
                return <tr key={module.key} className="hover:bg-slate-50/70">
                  <th className="whitespace-nowrap px-4 py-2.5 text-left font-semibold text-slate-800"><label className="inline-flex cursor-pointer items-center gap-2"><input type="checkbox" aria-label={`Select all ${module.label} permissions`} checked={allSelected} onChange={event => setModulePermissions(module, event.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2" />{module.label}</label></th>
                  {PERMISSION_ACTIONS.map(action => <td key={action.key} className="px-2 py-2.5 text-center"><input type="checkbox" aria-label={`${module.label} ${action.label}`} checked={Boolean(roleForm.permissions[module.key]?.[action.key])} disabled={!module.actions.includes(action.key)} onChange={event => setPermission(module.key, action.key, event.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-20" /></td>)}
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end"><button type="submit" disabled={busy || (editorMode === 'user' ? !selectedRoleUserId : !roleForm.name.trim())} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"><Save size={16} />{busy ? 'Saving…' : editorMode === 'user' ? 'Save user permissions' : editingRoleId ? 'Save role template' : 'Create role template'}</button></div>
      </form>

      <aside className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="space-y-2 border-b border-slate-100 pb-4"><h2 className="font-bold text-slate-900">Selected login</h2>{selectedRoleUser ? <><p className="text-sm font-semibold text-slate-800">{selectedRoleUser.name || 'Unnamed user'}</p><p className="text-xs text-slate-500">{selectedRoleUser.email} · {selectedRoleUser.accessRoleName || formatRole(selectedRoleUser.role)}</p><p className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-xs leading-5 text-emerald-900">Saving permissions updates this login only. Other users keep their current access.</p></> : <p className="text-sm text-slate-500">Choose a user from the dropdown to edit their access.</p>}</div>
        <div><h2 className="font-bold text-slate-900">Role templates</h2><p className="mt-1 text-xs text-slate-500">Editing a template updates assigned users unless they have individual permissions.</p></div>
        {roles.length ? rolePagination.pageItems.map(role => <div key={role._id} className={`rounded-lg border p-3 ${editingRoleId === role._id ? 'border-emerald-400 bg-emerald-50/50' : 'border-slate-200'}`}>
          <div className="flex items-start justify-between gap-2"><button type="button" onClick={() => editRole(role)} className="min-w-0 text-left"><span className="block truncate text-sm font-semibold text-slate-900">{role.name}{role.isBuiltin && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-500">Built-in</span>}</span><span className="mt-1 block text-xs text-slate-500">{formatRole(role.baseRole)} · {role.assignedUsers || 0} user(s)</span></button><button type="button" onClick={() => deleteRole(role)} disabled={busy || Boolean(role.assignedUsers) || role.isBuiltin} title={role.isBuiltin ? 'Built-in roles cannot be deleted' : role.assignedUsers ? 'Reassign users before deleting' : 'Delete role'} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-30"><Trash2 size={15} /></button></div>
        </div>) : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No custom roles yet.</p>}
        {roles.length > 0 && <PaginationControls {...rolePagination} onPageChange={rolePagination.setPage} />}
      </aside>
    </div>}

    {activeTab === 'users' && showCreateForm && <form onSubmit={createAccount} className="mx-auto w-full max-w-4xl space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Create login</h2><p className="mt-1 text-sm text-slate-500">Set the employee’s email and password, then assign a saved access role.</p></div><button type="button" onClick={() => setShowCreateForm(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Cancel</button></div>
      {canCreateMasterAdmin && accountForm.roleId === FULL_ACCESS_ROLE_ID && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">This creates a separate CEO-level full-access login. The existing CEO account stays unchanged.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Full name</span><input required value={accountForm.name} onChange={event => setAccountForm(current => ({ ...current, name: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
        <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Login email</span><input required type="email" value={accountForm.email} onChange={event => setAccountForm(current => ({ ...current, email: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
        <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Password</span><input required type="password" minLength={8} value={accountForm.password} onChange={event => setAccountForm(current => ({ ...current, password: event.target.value }))} autoComplete="new-password" className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /><span className="block text-xs font-normal text-slate-500">At least 8 characters, with an uppercase letter and a number.</span></label>
        <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Main role</span><select required value={accountForm.roleId} onChange={event => { const roleId = event.target.value; if (roleId === '__create_new_role__') { startCreateRoleForLogin(); return; } setAccountForm(current => ({ ...current, roleId, masterAdmin: roleId === FULL_ACCESS_ROLE_ID, branchId: '', branchIds: [], country: '' })); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">{availableRoles.length ? 'Choose a role' : 'No saved roles yet'}</option>{availableRoles.map(role => <option key={role._id} value={role._id}>{role.name}</option>)}<option value="__create_new_role__">+ Add new role…</option>{canCreateMasterAdmin && <option value={FULL_ACCESS_ROLE_ID}>CEO · Full CRM access</option>}</select></label>
        {needsBranch && <div className="sm:col-span-2"><BranchPicker branches={branches} selectedIds={accountForm.branchIds} required label="Assign branches" onChange={branchIds => setAccountForm(current => ({ ...current, branchIds, branchId: branchIds[0] || '', country: '' }))} /></div>}
      </div>
      {!availableRoles.length && <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">No shared roles are available yet. Create one in Roles & permissions.</p>}
      <div className="flex justify-end"><button type="submit" disabled={busy || (!accountForm.roleId && !accountForm.masterAdmin) || (needsBranch && !accountForm.branchIds.length)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"><Plus size={16} />{busy ? 'Creating…' : 'Create login'}</button></div>
    </form>}

    {activeTab === 'users' && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="font-bold text-slate-900">User accounts</h2><p className="mt-1 text-sm text-slate-500">All logins and assigned roles.</p></div><div className="flex w-full flex-wrap items-end gap-3 sm:w-auto"><label className="min-w-56 flex-1 space-y-1 text-sm font-medium text-slate-700"><span>Select user</span><select value={selectedAccountId} onChange={event => { const nextId = event.target.value; setSelectedAccountId(nextId); setSelectedUser(users.find(item => item._id === nextId) || null); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">Choose a user</option>{users.map(person => <option key={person._id} value={person._id}>{person.name || 'Unnamed user'} · {person.roleName || person.role}</option>)}</select></label><button type="button" onClick={() => setShowCreateForm(value => !value)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"><Plus size={16} />Create login</button></div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1650px] border-collapse text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr><th className="w-52 whitespace-nowrap px-5 py-3">User</th><th className="w-64 whitespace-nowrap px-5 py-3">Login ID</th><th className="w-40 whitespace-nowrap px-5 py-3">System role</th><th className="w-[320px] px-5 py-3">Access role</th><th className="w-28 whitespace-nowrap px-5 py-3">Status</th><th className="w-[470px] whitespace-nowrap px-5 py-3 text-right">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{userPagination.pageItems.map(person => {
        const isSystemAdmin = ['CEO', 'MASTER_ADMIN'].includes(person.role);
        const canManageAccount = !isSystemAdmin || (canManageMasterAdmins && person.role === 'MASTER_ADMIN');
        const draftRole = userRoleDrafts[person._id] || '';
        const draftRoleDetails = roles.find(role => role._id === draftRole);
        const currentRole = roles.find(role => role._id === person.accessRoleId);
        const personRoles = currentRole && !availableRoles.some(role => role._id === currentRole._id) ? [...availableRoles, currentRole] : availableRoles;
        const needsBranchScope = Boolean(draftRoleDetails);
        const draftBranches = userBranchDrafts[person._id] || [];
        const currentBranchIds = (person.branchIds?.length ? person.branchIds : person.branchId ? [person.branchId] : []).map(String).sort();
        const nextBranchIds = draftBranches.map(String).sort();
        const branchesUnchanged = currentBranchIds.length === nextBranchIds.length && currentBranchIds.every((value, index) => value === nextBranchIds[index]);
        const canDeleteAccount = person._id !== String(user?._id || user?.id || '') && person.role !== 'CEO' && person.systemRole !== 'CEO' && (!isSystemAdmin || (canManageMasterAdmins && person.role === 'MASTER_ADMIN'));
        return <tr key={person._id} onClick={() => { setSelectedAccountId(person._id); setSelectedUser(person); }} className="cursor-pointer hover:bg-slate-50">
          <td className="whitespace-nowrap px-5 py-3.5 font-semibold text-slate-900">{person.name || 'Unnamed user'}</td>
          <td className="whitespace-nowrap px-5 py-3.5 text-slate-700">{person.email}</td>
          <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">{person.roleName || person.role}</td>
          <td className="px-5 py-3.5">{isSystemAdmin ? <span className="whitespace-nowrap text-sm text-slate-500">Full access</span> : <div className="flex min-w-56 flex-col gap-2"><select value={draftRole} onClick={event => event.stopPropagation()} onChange={event => setUserRoleDrafts(current => ({ ...current, [person._id]: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">Unassigned</option>{personRoles.map(role => <option key={role._id} value={role._id}>{role.name}</option>)}</select>{needsBranchScope && <div onClick={event => event.stopPropagation()}><BranchPicker compact branches={branches} selectedIds={draftBranches} required label="Assigned branches" onChange={branchIds => setUserBranchDrafts(current => ({ ...current, [person._id]: branchIds }))} /></div>}</div>}</td>
          <td className="whitespace-nowrap px-5 py-3.5"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${person.isActive === false ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{person.isActive === false ? 'Disabled' : 'Active'}</span></td>
          <td className="whitespace-nowrap px-5 py-3.5 text-right">{canManageAccount && <div className="inline-flex flex-nowrap items-center gap-2" onClick={event => event.stopPropagation()}>{person._id !== String(user?._id || user?.id || '') && person.role !== 'CEO' && person.systemRole !== 'CEO' && <button type="button" onClick={() => { setEditingAccount(person); setEditAccountForm({ name: person.name || '', email: person.email || '' }); setError(''); }} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-300 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50"><Pencil size={13} />Edit</button>}{!isSystemAdmin && <button type="button" onClick={() => saveUserRole(person)} disabled={busy || !draftRole || (needsBranchScope && !draftBranches.length) || (draftRole === person.accessRoleId && branchesUnchanged)} className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-40">Save role</button>}<button type="button" onClick={() => { setPasswordUser(person); setNewPassword(''); }} className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">Reset password</button><button type="button" onClick={() => toggleUserActive(person)} disabled={busy} className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40">{person.isActive === false ? 'Activate' : 'Disable'}</button>{canDeleteAccount && <button type="button" onClick={() => deleteUser(person)} disabled={busy} className="shrink-0 whitespace-nowrap rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40">Delete user</button>}</div>}</td>
        </tr>;
      })}{!users.length && <tr><td colSpan="6" className="px-5 py-10 text-center text-slate-500">No user accounts found.</td></tr>}</tbody></table></div>
      <PaginationControls {...userPagination} onPageChange={userPagination.setPage} />
    </section>}

    {generatedCredentials && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setGeneratedCredentials(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="created-login-title" className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><h2 id="created-login-title" className="text-lg font-bold text-slate-900">Login created</h2><p className="mt-1 text-sm text-slate-500">Share these credentials securely. The password will not be shown again.</p></div><button type="button" onClick={() => setGeneratedCredentials(null)} aria-label="Close" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">×</button></div><dl className="mt-5 space-y-3 rounded-lg bg-slate-50 p-4 text-sm"><div><dt className="text-xs font-semibold uppercase text-slate-500">Name / role</dt><dd className="mt-1 font-semibold text-slate-900">{generatedCredentials.name} · {generatedCredentials.roleName}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-500">Login ID</dt><dd className="mt-1 font-mono text-slate-900">{generatedCredentials.email}</dd></div>{generatedCredentials.userId && <div><dt className="text-xs font-semibold uppercase text-slate-500">Account ID</dt><dd className="mt-1 break-all font-mono text-slate-700">{generatedCredentials.userId}</dd></div>}<div><dt className="text-xs font-semibold uppercase text-slate-500">Initial password</dt><dd className="mt-1 font-mono text-slate-900">{generatedCredentials.password}</dd></div></dl><div className="mt-5 flex justify-end"><button type="button" onClick={() => setGeneratedCredentials(null)} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">Done</button></div></section>
    </div>}

    {selectedUser && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-3" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) closeSelectedUser(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="user-access-title" className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"><header className="flex items-start justify-between border-b border-slate-200 px-5 py-4"><div><h2 id="user-access-title" className="text-lg font-bold text-slate-900">{selectedUser.name || 'User access'}</h2><p className="mt-1 text-sm text-slate-500">Login ID: {selectedUser.email} · {selectedUser.roleName || selectedUser.role}</p></div><button type="button" onClick={closeSelectedUser} aria-label="Close" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">×</button></header><div className="overflow-auto p-5"><div className="mb-4 grid gap-3 text-sm sm:grid-cols-3"><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-500">Account ID</p><p className="mt-1 break-all font-mono text-slate-800">{selectedUser._id}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-500">Assigned role</p><p className="mt-1 font-semibold text-slate-800">{selectedUser.roleName || selectedUser.role}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-500">Scope</p><p className="mt-1 font-semibold text-slate-800">{branches.find(branch => branch._id === selectedUser.branchId)?.name || selectedUser.country || 'Global'}</p></div></div><h3 className="mb-2 font-bold text-slate-900">Assigned module access</h3><div className="overflow-x-auto rounded-lg border border-slate-200"><table className="min-w-[760px] w-full border-collapse text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr><th className="px-4 py-3 text-left">Module / option</th>{PERMISSION_ACTIONS.map(action => <th key={action.key} className="px-2 py-3">{action.label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{ACCESS_MODULES.map(module => <tr key={module.key}><th className="px-4 py-2.5 text-left font-medium text-slate-700">{module.label}</th>{PERMISSION_ACTIONS.map(action => <td key={action.key} className="px-2 py-2.5 text-center">{selectedUser.role === 'CEO' || selectedUser.role === 'MASTER_ADMIN' || Boolean(selectedUser.permissions?.[module.key]?.[action.key]) ? <span className="font-bold text-emerald-700">✓</span> : <span className="text-slate-300">—</span>}</td>)}</tr>)}</tbody></table></div><p className="mt-3 text-xs text-slate-500">Only granted actions are available to the selected user. Passwords are stored as hashes and can’t be viewed; use Reset password to set a new one.</p></div></section>
    </div>}

    {editingAccount && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditingAccount(null); }}><form onSubmit={saveAccountDetails} role="dialog" aria-modal="true" aria-labelledby="edit-account-title" className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><h2 id="edit-account-title" className="text-lg font-bold text-slate-900">Edit user</h2><p className="mt-1 text-sm text-slate-500">Update the display name and login email.</p></div><button type="button" onClick={() => setEditingAccount(null)} aria-label="Close" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">×</button></div>{error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}<label className="mt-5 block space-y-1.5 text-sm font-medium text-slate-700"><span>Full name</span><input required minLength={2} maxLength={120} value={editAccountForm.name} onChange={event => setEditAccountForm(current => ({ ...current, name: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" /></label><label className="mt-4 block space-y-1.5 text-sm font-medium text-slate-700"><span>Login email</span><input required type="email" value={editAccountForm.email} onChange={event => setEditAccountForm(current => ({ ...current, email: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" /><span className="text-xs font-normal text-slate-500">The updated email becomes the user’s login ID.</span></label><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setEditingAccount(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Save size={15} />{busy ? 'Saving…' : 'Save changes'}</button></div></form></div>}
    {passwordUser && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPasswordUser(null); }}><form onSubmit={resetUserPassword} role="dialog" aria-modal="true" aria-labelledby="reset-password-title" className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl"><h2 id="reset-password-title" className="text-lg font-bold text-slate-900">Reset password</h2><p className="mt-1 text-sm text-slate-500">Set a new password for {passwordUser.email}. This signs out their current sessions.</p><label className="mt-4 block space-y-1.5 text-sm font-medium text-slate-700"><span>New password</span><input required type="password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} autoComplete="new-password" className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /><span className="text-xs font-normal text-slate-500">At least 8 characters, with an uppercase letter and a number.</span></label><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setPasswordUser(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button type="submit" disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Set password</button></div></form></div>}
  </div>;
}
