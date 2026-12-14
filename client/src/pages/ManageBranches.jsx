import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Building2, Plus, Globe, MapPin, Trash2, Pencil, AlertCircle, CheckCircle, X, Search } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';
import './ManageBranches.css';

const COUNTRIES_FALLBACK = [
  'Australia', 'India', 'Canada', 'United Kingdom', 'United States',
  'New Zealand', 'Germany', 'France', 'UAE', 'Singapore'
];

export default function ManageBranches() {
  const { isCEO, isDirector, user, hasPermission } = useAuth();
  const hasIndividualAccess = Boolean(user?.accessRoleId);
  const countryIsFixed = isDirector || Boolean(hasIndividualAccess && user?.country);
  const canViewBranches = isCEO || (hasIndividualAccess ? hasPermission('branches', 'list') : isDirector);
  const canAddBranches = isCEO || (hasIndividualAccess ? hasPermission('branches', 'entry') : isDirector);
  const canEditBranches = isCEO || (hasIndividualAccess ? hasPermission('branches', 'edit') : isDirector);
  const canDeleteBranches = isCEO || (hasIndividualAccess && hasPermission('branches', 'delete'));

  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [actionMsg, setActionMsg] = useState({ type: '', text: '' });
  const [searchTerm, setSearchTerm] = useState('');
  const [countryFilter, setCountryFilter] = useState('all');
  const [deleteConfirm, setDeleteConfirm] = useState(null); // branchId to confirm

  const [editingId, setEditingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const openForm = (branch = null) => {
    setEditingId(branch?._id || null);
    setForm({ name: branch?.name || '', country: branch?.country || (countryIsFixed ? user?.country : '') || '', state: branch?.state || '', city: branch?.city || '', area: branch?.area || '' });
    setStatesList(branch?.state ? [branch.state] : []);
    setCitiesList([]);
    setLoadingStates(false);
    setLoadingCities(false);
    setShowForm(true);
    setDeleteConfirm(null);
    setActionMsg({ type: '', text: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // Form state
  const [form, setForm] = useState({ name: '', country: '', state: '', city: '', area: '' });
  const [countriesList, setCountriesList] = useState([]);
  const [statesList, setStatesList] = useState([]);
  const [citiesList, setCitiesList] = useState([]);
  const [loadingStates, setLoadingStates] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fetchBranches = async () => {
    try {
      const res = await axios.get('/api/meta/branches', { withCredentials: true });
      setBranches(res.data || []);
    } catch (err) {
      console.error(err);
      setActionMsg({ type: 'error', text: err.response?.data?.detail || 'Could not load the branch list. Please refresh and try again.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBranches();
    // Load countries list
    axios.get('/api/meta/countries').then(res => {
      setCountriesList(res.data || []);
    }).catch(() => {
      setCountriesList(COUNTRIES_FALLBACK.map(c => ({ name: c, code: c })));
    });
  }, []);

  useEffect(() => {
    if (!showForm || !form.country) return;
    let active = true;
    setLoadingStates(true);
    axios.post('/api/meta/states', { country: form.country })
      .then(res => { if (active) setStatesList(res.data.states || []); })
      .catch(() => { if (active) setStatesList([]); })
      .finally(() => { if (active) setLoadingStates(false); });
    return () => { active = false; };
  }, [showForm, form.country]);

  useEffect(() => {
    if (!showForm || !form.country || !form.state) return;
    let active = true;
    setLoadingCities(true);
    axios.post('/api/meta/cities', { country: form.country, state: form.state })
      .then(res => { if (active) setCitiesList(res.data.cities || []); })
      .catch(() => { if (active) setCitiesList([]); })
      .finally(() => { if (active) setLoadingCities(false); });
    return () => { active = false; };
  }, [showForm, form.country, form.state]);

  const handleCountryChange = (country) => {
    setForm(prev => ({ ...prev, country, state: '', city: '', area: '' }));
    setStatesList([]);
    setCitiesList([]);
    setLoadingStates(false);
    setLoadingCities(false);
  };
  const handleStateChange = (state) => {
    setForm(prev => ({ ...prev, state, city: '', area: '' }));
    setCitiesList([]);
    setLoadingCities(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const country = countryIsFixed ? user?.country : form.country;
    if (editingId ? !canEditBranches : !canAddBranches) return;
    if (!form.name.trim() || !country || !form.city.trim()) {
      setActionMsg({ type: 'error', text: 'Branch name, country, and city are all required.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await axios({ method: editingId ? 'put' : 'post', url: editingId ? '/api/meta/branches/' + editingId : '/api/meta/branches', data: {
        name: form.name.trim(),
        country,
        state: form.state.trim() || null,
        city: form.city.trim(),
        area: form.area.trim() || null,
      }, withCredentials: true });
      const createdBranch = res.data?.branch;
      if (createdBranch) {
        setBranches(current => editingId ? current.map(b => b._id === editingId ? createdBranch : b) : [createdBranch, ...current]);
      } else {
        await fetchBranches();
      }
      setActionMsg({ type: 'success', text: editingId ? 'Branch updated successfully.' : 'Branch added successfully.' });
      setForm({ name: '', country: '', state: '', city: '', area: '' });
      setStatesList([]);
      setCitiesList([]);
      setShowForm(false);
    } catch (err) {
      setActionMsg({ type: 'error', text: err.response?.data?.detail || 'Failed to save branch.' });
    } finally {
      setSubmitting(false);
    }

    setTimeout(() => setActionMsg({ type: '', text: '' }), 5000);
  };

  const handleDelete = async (branchId) => {
    if (deletingId) return;
    setDeletingId(branchId);
    try {
      await axios.delete(`/api/meta/branches/${branchId}`, { withCredentials: true });
      setActionMsg({ type: 'success', text: '✅ Branch deleted successfully.' });
      setDeleteConfirm(null);
      setBranches(current => current.filter(b => b._id !== branchId));
      if (editingId === branchId) setShowForm(false);
    } catch (err) {
      setActionMsg({ type: 'error', text: err.response?.data?.detail || 'Failed to delete branch.' });
      setDeleteConfirm(null);
    }
    setDeletingId(null);
    setTimeout(() => setActionMsg({ type: '', text: '' }), 4000);
  };

  const uniqueCountries = Array.from(new Set(branches.map(b => b.country).filter(Boolean))).sort();

  const filtered = branches.filter(b => {
    const matchesSearch = !searchTerm ||
      b.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      b.city?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      b.country?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCountry = countryFilter === 'all' || b.country === countryFilter;
    return matchesSearch && matchesCountry;
  });
  const branchPagination = useClientPagination(filtered, 10, JSON.stringify([searchTerm, countryFilter]));

  if (!canViewBranches) {
    return (
      <div style={{ textAlign: 'center', padding: '4rem', color: '#64748b' }}>
        <AlertCircle size={48} style={{ margin: '0 auto 1rem', color: '#ef4444' }} />
        <h2>Access Denied</h2>
        <p>You don't have permission to view branches.</p>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-header">
        <div className="mb-header-left">
          <div className="mb-icon-wrapper">
            <Building2 size={20} color="white" />
          </div>
          <div>
            <h1 className="mb-title">Manage Branches</h1>
            <p className="mb-subtitle">
              {isCEO ? 'All branches globally' : `Branches in ${user?.country || 'your assigned area'}`} - {branches.length} total
            </p>
          </div>
        </div>
        {(canAddBranches || (showForm && canEditBranches)) && <button
          className="mb-add-btn"
          disabled={submitting} onClick={() => showForm ? setShowForm(false) : openForm()}
        >
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? 'Cancel' : 'Add Branch'}
        </button>}
      </div>

      {/* Alert */}
      {actionMsg.text && (
        <div className={`mb-alert ${actionMsg.type}`}>
          {actionMsg.type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
          {actionMsg.text}
        </div>
      )}

      {/* Add Branch Form */}
      {showForm && (
        <div className="mb-form-card">
          <h2 className="mb-form-title">
            {editingId ? <Pencil size={16} /> : <Plus size={16} />} {editingId ? 'Edit Branch' : 'New Branch'}
          </h2>
          <form onSubmit={handleSubmit} className="mb-form">
            {/* Branch Name */}
            <div className="mb-field">
              <label className="mb-label"><Building2 size={13} /> Branch Name <span style={{ color: 'red' }}>*</span></label>
              <input
                type="text"
                className="mb-input"
                placeholder="e.g. Surat Central, Melbourne East"
                value={form.name}
                onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                required
              />
            </div>

            <div className="mb-form-row">
              {/* Country */}
              <div className="mb-field">
                <label className="mb-label"><Globe size={13} /> Country <span style={{ color: 'red' }}>*</span></label>
                {countryIsFixed ? (
                  <div className="mb-auto-field">🌍 {user?.country} <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>(auto-assigned)</span></div>
                ) : (
                  <select
                    className="mb-input"
                    value={form.country}
                    onChange={e => handleCountryChange(e.target.value)}
                    required
                  >
                    <option value="">— Select Country —</option>
                    {countriesList.map(c => (
                      <option key={c.code || c.name} value={c.name || c}>{c.name || c}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* State */}
              <div className="mb-field">
                <label className="mb-label"><MapPin size={13} /> State / Province</label>
                <select
                  className="mb-input"
                  value={form.state}
                  onChange={e => handleStateChange(e.target.value)}
                  disabled={!form.country && !countryIsFixed || loadingStates}
                >
                  <option value="">{loadingStates ? 'Loading...' : '— Select State —'}</option>
                  {form.state && !statesList.includes(form.state) && <option value={form.state}>{form.state}</option>}{statesList.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              {/* City */}
              <div className="mb-field">
                <label className="mb-label"><MapPin size={13} /> City <span style={{ color: 'red' }}>*</span></label>
                <input
                  className="mb-input"
                  value={form.city}
                  onChange={e => setForm(p => ({ ...p, city: e.target.value }))}
                  list="branch-cities"
                  placeholder={loadingCities ? 'Loading cities...' : 'Select or type a city'}
                  required
                />
                <datalist id="branch-cities">
                  {citiesList.map(c => <option key={c} value={c} />)}
                </datalist>
              </div>
            </div>

            {/* Area */}
            <div className="mb-field">
              <label className="mb-label"><MapPin size={13} /> Area / Locality <span style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 400 }}>(optional)</span></label>
              <input
                type="text"
                className="mb-input"
                placeholder="e.g. Ring Road, Mall Area, Andheri West"
                value={form.area}
                onChange={e => setForm(p => ({ ...p, area: e.target.value }))}
              />
            </div>

            <button type="submit" className="mb-submit-btn" disabled={submitting}>
              {submitting ? 'Saving...' : editingId ? 'Save Changes' : '+ Add Branch'}
            </button>
          </form>
        </div>
      )}

      {/* Filters */}
      {!loading && branches.length > 0 && (
        <div className="mb-filters">
          <div className="mb-filter-group search-group">
            <Search size={15} className="mb-search-icon" />
            <input
              type="text"
              placeholder="Search branches..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="mb-search-input"
            />
          </div>
          {isCEO && uniqueCountries.length > 1 && (
            <select
              value={countryFilter}
              onChange={e => setCountryFilter(e.target.value)}
              className="mb-filter-select"
            >
              <option value="all">All Countries</option>
              {uniqueCountries.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </div>
      )}

      {/* Branches list */}
      {loading ? (
        <div className="mb-loading">Loading branches...</div>
      ) : filtered.length === 0 ? (
        <div className="mb-empty">
          <Building2 size={40} className="mb-empty-icon" />
          <p>{branches.length === 0 ? 'No branches yet. Click "Add Branch" to create the first one.' : 'No branches match your search.'}</p>
        </div>
      ) : (
        <>
        <div className="mb-grid">
          {branchPagination.pageItems.map(branch => (
            <div key={branch._id} className="mb-card">
              <div className="mb-card-left">
                <div className="mb-card-avatar">
                  {branch.name?.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="mb-card-name">{branch.name}</div>
                  <div className="mb-card-badges">
                    {branch.city && (
                      <span className="mb-badge city">📍 {branch.city}</span>
                    )}
                    {branch.area && (
                      <span className="mb-badge area">🏘 {branch.area}</span>
                    )}
                    {branch.country && (
                      <span className="mb-badge country">🌍 {branch.country}</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="mb-card-right">
                {canEditBranches && <button className="mb-delete-btn mb-edit-btn" disabled={submitting || !!deletingId} onClick={() => openForm(branch)}><Pencil size={15} /> Edit</button>}
                {canDeleteBranches && (deleteConfirm === branch._id ? (
                  <div className="mb-delete-confirm">
                    <span>Delete?</span>
                    <button className="mb-confirm-yes" disabled={!!deletingId || submitting} onClick={() => handleDelete(branch._id)}>{deletingId === branch._id ? 'Deleting...' : 'Yes, delete'}</button>
                    <button className="mb-confirm-no" disabled={!!deletingId} onClick={() => setDeleteConfirm(null)}>No</button>
                  </div>
                ) : (
                  <button
                    className="mb-delete-btn"
                    title="Delete branch" disabled={!!deletingId || submitting}
                    onClick={() => setDeleteConfirm(branch._id)}
                  >
                    <Trash2 size={15} /> Delete
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <PaginationControls {...branchPagination} onPageChange={branchPagination.setPage} />
        </>
      )}
    </div>
  );
}
