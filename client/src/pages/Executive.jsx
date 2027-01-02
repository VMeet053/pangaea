import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { userDisplayName } from '../lib/userDisplayName';
import { GitBranch, Mail, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import './Executive.css';

const blankForm = { name: '', title: '', email: '', parentId: '' };
const branchColors = ['#0b8f83', '#9353cf', '#2781d5', '#df9a18', '#d65d52'];

function ExecutiveNode({ node, nodeById, childrenByParent, canEdit, onAdd, onEdit, onDelete, depth = 0, ancestors = new Set() }) {
  if (ancestors.has(node._id)) return null;
  const nextAncestors = new Set(ancestors);
  nextAncestors.add(node._id);
  const children = childrenByParent.get(node._id) || [];
  const manager = node.parentId ? nodeById.get(node.parentId) : null;

  return (
    <div className={`executive-tree-node executive-tree-node--level-${depth % branchColors.length}`} style={{ '--branch-color': branchColors[depth % branchColors.length] }}>
      <article className="executive-node-card">
        <div className="executive-node-icon" aria-hidden="true">{node.name?.trim()?.charAt(0)?.toUpperCase() || <Users size={19} />}</div>
        <p className="executive-node-title">{node.title}</p>
        <h2 className="executive-node-name">{node.name}</h2>
        <div className="executive-node-reporting">
          <span>Reports to</span>
          <strong>{manager ? `${manager.name} · ${manager.title}` : 'No manager assigned'}</strong>
        </div>
        {node.email && <a className="executive-node-email" href={`mailto:${node.email}`}><Mail size={14} />{node.email}</a>}
        {canEdit && <div className="executive-node-actions">
          <button type="button" onClick={() => onAdd(node)} title={`Add a report under ${node.name}`} aria-label={`Add a report under ${node.name}`}><Plus size={15} /> Add report</button>
          <button type="button" onClick={() => onEdit(node)} title={`Edit ${node.name}`} aria-label={`Edit ${node.name}`}><Pencil size={15} /></button>
          <button type="button" className="danger" onClick={() => onDelete(node)} title={`Delete ${node.name}`} aria-label={`Delete ${node.name}`}><Trash2 size={15} /></button>
        </div>}
      </article>
      {children.length > 0 && <div className="executive-node-children">
        {children.map(child => <ExecutiveNode key={child._id} node={child} nodeById={nodeById} childrenByParent={childrenByParent} canEdit={canEdit} onAdd={onAdd} onEdit={onEdit} onDelete={onDelete} depth={depth + 1} ancestors={nextAncestors} />)}
      </div>}
    </div>
  );
}

function ExecutiveForm({ form, setForm, editing, nodes, onClose, onSubmit, saving, error }) {
  const blockedParentIds = useMemo(() => {
    if (!editing?._id) return new Set();
    const childrenByParent = new Map();
    nodes.forEach(node => {
      if (!node.parentId) return;
      if (!childrenByParent.has(node.parentId)) childrenByParent.set(node.parentId, []);
      childrenByParent.get(node.parentId).push(node._id);
    });
    const descendants = new Set([editing._id]);
    const pending = [editing._id];
    while (pending.length) {
      const parentId = pending.pop();
      (childrenByParent.get(parentId) || []).forEach(childId => {
        if (!descendants.has(childId)) { descendants.add(childId); pending.push(childId); }
      });
    }
    return descendants;
  }, [editing, nodes]);

  return (
    <div className="executive-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="executive-modal" role="dialog" aria-modal="true" aria-labelledby="executive-form-title">
        <header className="executive-modal-header">
          <div><p className="executive-modal-eyebrow">Organization chart</p><h2 id="executive-form-title">{editing ? 'Edit executive' : 'Add executive'}</h2></div>
          <button type="button" className="executive-icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </header>
        <form onSubmit={onSubmit} className="executive-form">
          <label>Full name<input required maxLength={120} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Enter name" autoFocus /></label>
          <label>Role / title<input required maxLength={100} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} placeholder="e.g. CEO, Director, Manager" /></label>
          <label>Email <span>(optional)</span><input type="email" maxLength={254} value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} placeholder="name@example.com" /></label>
          <label>Reports to<select value={form.parentId} onChange={event => setForm({ ...form, parentId: event.target.value })}>
            <option value="">No manager (top level)</option>
            {nodes.filter(node => !blockedParentIds.has(node._id)).map(node => <option key={node._id} value={node._id}>{userDisplayName(node)}</option>)}
          </select></label>
          {error && <p role="alert" className="executive-form-error">{error}</p>}
          <footer className="executive-modal-footer"><button type="button" className="executive-secondary-button" onClick={onClose}>Cancel</button><button className="executive-primary-button" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add to chart'}</button></footer>
        </form>
      </section>
    </div>
  );
}

export default function Executive() {
  const { user } = useAuth();
  const hasExecutiveEntry = Boolean(user?.permissions?.executive?.entry);
  const canEdit = hasExecutiveEntry || [user?.role, user?.systemRole].some(role => ['CEO', 'MASTER_ADMIN'].includes(String(role || '').trim().toUpperCase()));
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(blankForm);
  const [editing, setEditing] = useState(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadChart = useCallback(async () => {
    setLoadError('');
    try {
      const response = await axios.get('/api/executives', { withCredentials: true });
      setNodes(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      setLoadError(error.response?.data?.detail || 'Could not load the executive chart. Please refresh and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadChart(); }, [loadChart]);

  const nodeById = useMemo(() => new Map(nodes.map(node => [node._id, node])), [nodes]);
  const nodeIds = useMemo(() => new Set(nodeById.keys()), [nodeById]);
  const childrenByParent = useMemo(() => {
    const map = new Map();
    nodes.forEach(node => {
      if (!node.parentId || !nodeIds.has(node.parentId)) return;
      if (!map.has(node.parentId)) map.set(node.parentId, []);
      map.get(node.parentId).push(node);
    });
    map.forEach(children => children.sort((a, b) => a.name.localeCompare(b.name)));
    return map;
  }, [nodes, nodeIds]);
  const roots = useMemo(() => nodes.filter(node => !node.parentId || !nodeIds.has(node.parentId)).sort((a, b) => {
    const aRank = /\bceo\b/i.test(a.title) ? 0 : 1;
    const bRank = /\bceo\b/i.test(b.title) ? 0 : 1;
    return aRank - bRank || a.name.localeCompare(b.name);
  }), [nodes, nodeIds]);

  const openAdd = parent => {
    setEditing(null);
    setForm({ ...blankForm, parentId: parent?._id || '' });
    setFormError('');
    setNotice('');
    setIsFormOpen(true);
  };
  const openEdit = node => {
    setEditing(node);
    setForm({ name: node.name || '', title: node.title || '', email: node.email || '', parentId: node.parentId || '' });
    setFormError('');
    setNotice('');
    setIsFormOpen(true);
  };
  const closeForm = () => { if (!saving) { setEditing(null); setFormError(''); setIsFormOpen(false); } };

  const submitForm = async event => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = { ...form, name: form.name.trim(), title: form.title.trim(), email: form.email.trim(), parentId: form.parentId || null };
      if (editing) await axios.put(`/api/executives/${editing._id}`, payload, { withCredentials: true });
      else await axios.post('/api/executives', payload, { withCredentials: true });
      setEditing(null);
      setIsFormOpen(false);
      setNotice(editing ? 'Executive chart entry updated.' : 'Executive added to the chart.');
      await loadChart();
    } catch (error) {
      setFormError(error.response?.data?.detail || 'Could not save this executive. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const deleteNode = async node => {
    const directReports = nodes.filter(item => item.parentId === node._id).length;
    const reportNote = directReports ? ` ${directReports} direct report${directReports === 1 ? '' : 's'} will move to ${node.parentId ? 'the same manager' : 'the top level'}.` : '';
    if (!window.confirm(`Delete ${node.name} (${node.title}) from the executive chart?${reportNote}`)) return;
    setNotice('');
    try {
      await axios.delete(`/api/executives/${node._id}`, { withCredentials: true });
      setNotice('Executive removed from the chart.');
      await loadChart();
    } catch (error) {
      setLoadError(error.response?.data?.detail || 'Could not delete this executive. Please try again.');
    }
  };

  return (
    <div className="executive-page">
      {notice && <p className="executive-notice" role="status">{notice}</p>}
      {loadError && <div className="executive-error" role="alert"><span>{loadError}</span><button type="button" onClick={loadChart}>Retry</button></div>}

      <section className="executive-chart-panel" aria-label="Executive organization chart">
        {canEdit && nodes.length > 0 && <div className="executive-chart-toolbar"><button type="button" className="executive-primary-button" onClick={() => openAdd(null)}><Plus size={17} /> Add executive</button></div>}
        {loading ? <p className="executive-empty" role="status">Loading organization chart…</p>
          : !loadError && roots.length === 0 ? <div className="executive-empty-state"><div className="executive-empty-icon"><GitBranch size={25} /></div><h2>{canEdit ? 'Start the organization chart' : 'Organization chart is being prepared'}</h2><p>{canEdit ? 'Add the top-level executive first, then add each person under their manager.' : 'The organization chart will appear here once it has been set up.'}</p>{canEdit && <button type="button" className="executive-primary-button" onClick={() => openAdd(null)}><Plus size={17} /> Add first executive</button>}</div>
          : !loadError && <div className="executive-chart-scroll"><div className="executive-chart-forest">{roots.map(node => <ExecutiveNode key={node._id} node={node} nodeById={nodeById} childrenByParent={childrenByParent} canEdit={canEdit} onAdd={openAdd} onEdit={openEdit} onDelete={deleteNode} />)}</div></div>}
      </section>

      {canEdit && <p className="executive-editor-hint">Only the CEO can manage chart entries. Other users can view the reporting tree.</p>}
      {canEdit && isFormOpen && <ExecutiveForm form={form} setForm={setForm} editing={editing} nodes={nodes} onClose={closeForm} onSubmit={submitForm} saving={saving} error={formError} />}
    </div>
  );
}
