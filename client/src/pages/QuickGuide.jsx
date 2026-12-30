import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, BookOpenText, Check, ChevronRight, Lightbulb, Search, X } from 'lucide-react';
import { guideSections } from '../data/quickGuideContent';
import './QuickGuide.css';

const storageKey = 'crm-quick-guide-progress';
const sections = guideSections.map((section, sectionIndex) => ({
  ...section,
  entries: section.entries.map((entry, entryIndex) => ({
    ...entry, id: `${sectionIndex}-${entryIndex}`, sectionTitle: section.title
  }))
}));
const entries = sections.flatMap(section => section.entries);

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}

function GuideDialog({ entry, progress, onToggleStep, onComplete, onClose, onNavigate, canOpen, onOpenPage }) {
  const dialog = useRef(null);
  const index = entries.findIndex(item => item.id === entry.id);
  const checked = Array.isArray(progress[entry.id]) ? progress[entry.id] : [];

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  useEffect(() => { if (dialog.current) dialog.current.scrollTop = 0; }, [entry.id]);

  return (
    <dialog
      ref={dialog}
      className="quick-guide-dialog"
      aria-labelledby="quick-guide-dialog-title"
      onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="quick-guide-dialog-inner">
        <div className="quick-guide-dialog-header">
          <div>
            <p className="quick-guide-eyebrow">{entry.sectionTitle}</p>
            <h2 id="quick-guide-dialog-title">{entry.title}</h2>
            <p className="quick-guide-summary">{entry.summary}</p>
          </div>
          <button type="button" className="quick-guide-icon-button" onClick={onClose} aria-label="Close guide">
            <X size={20} />
          </button>
        </div>
        <div className="quick-guide-step-heading">
          <h3>Step-by-step instructions</h3>
          <span>{checked.length} of {entry.steps.length} read</span>
        </div>
        <ol className="quick-guide-steps">
          {entry.steps.map((step, stepIndex) => (
            <li key={step}>
              <label className={checked.includes(stepIndex) ? 'quick-guide-step-read' : ''}>
                <span className="quick-guide-step-number">{checked.includes(stepIndex) ? <Check size={16} /> : stepIndex + 1}</span>
                <span className="quick-guide-step-text">{step}</span>
                <input
                  type="checkbox"
                  checked={checked.includes(stepIndex)}
                  onChange={() => onToggleStep(entry.id, stepIndex)}
                  aria-label={`Mark step ${stepIndex + 1} as read`}
                />
              </label>
            </li>
          ))}
        </ol>
        {entry.tip && <aside className="quick-guide-tip"><Lightbulb size={19} /><span><strong>Helpful tip</strong><br />{entry.tip}</span></aside>}
        <div className="quick-guide-dialog-actions">
          {canOpen(entry.accessPath)
            ? <Link className="quick-guide-primary" to={entry.path} onClick={() => { onClose(); onOpenPage?.(); }}>Open page <ArrowRight size={16} /></Link>
            : <span className="quick-guide-availability">This page may be available to other roles.</span>}
          <button type="button" className="quick-guide-secondary" onClick={() => onComplete(entry.id, entry.steps.length)}>
            <Check size={16} /> Mark all read
          </button>
        </div>
        <div className="quick-guide-dialog-nav">
          <button type="button" disabled={index === 0} onClick={() => onNavigate(entries[index - 1].id)}><ArrowLeft size={16} /> Previous topic</button>
          <button type="button" disabled={index === entries.length - 1} onClick={() => onNavigate(entries[index + 1].id)}>Next topic <ArrowRight size={16} /></button>
        </div>
      </div>
    </dialog>
  );
}

export default function QuickGuide({ guidePaths: providedPaths, onOpenPage }) {
  const outlet = useOutletContext();
  const guidePaths = providedPaths || outlet?.guidePaths || [];
  const [query, setQuery] = useState('');
  const [section, setSection] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [progress, setProgress] = useState(loadProgress);
  const selected = entries.find(entry => entry.id === selectedId);
  const availablePaths = useMemo(() => new Set(guidePaths), [guidePaths]);
  const canOpen = path => availablePaths.has(path) || path === '/profile';
  const normalizedQuery = query.trim().toLowerCase();
  const visible = sections
    .filter(group => !section || group.title === section)
    .map(group => ({
      ...group,
      entries: group.entries.filter(entry => !normalizedQuery ||
        [group.title, entry.title, entry.summary, ...entry.steps, entry.tip].join(' ').toLowerCase().includes(normalizedQuery))
    }))
    .filter(group => group.entries.length);

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(progress)); } catch { /* Progress remains available in this session. */ }
  }, [progress]);

  const toggleStep = (id, step) => setProgress(previous => {
    const current = Array.isArray(previous[id]) ? previous[id] : [];
    return { ...previous, [id]: current.includes(step) ? current.filter(item => item !== step) : [...current, step] };
  });
  const complete = (id, count) => setProgress(previous => ({ ...previous, [id]: Array.from({ length: count }, (_, index) => index) }));

  return (
    <div className="quick-guide-page">
      <header className="quick-guide-hero">
        <div className="quick-guide-hero-icon"><BookOpenText size={28} /></div>
        <div className="quick-guide-hero-copy">
          <p className="quick-guide-eyebrow">CRM help centre</p>
          <h1>Quick Guide</h1>
          <p>Learn how to use the CRM with simple English instructions, one step at a time.</p>
        </div>
        <button className="quick-guide-primary" type="button" onClick={() => setSelectedId(entries[0].id)}>
          <BookOpen size={17} /> Start guide
        </button>
      </header>
      <div className="quick-guide-controls">
        <div className="quick-guide-search">
          <Search size={19} aria-hidden="true" />
          <input value={query} onChange={event => setQuery(event.target.value)} aria-label="Search guide" placeholder="Search modules, actions or steps..." />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={16} /></button>}
        </div>
        <label className="quick-guide-category">
          <span>Category</span>
          <select value={section} onChange={event => setSection(event.target.value)}>
            <option value="">All categories</option>
            {sections.map(group => <option key={group.title} value={group.title}>{group.title}</option>)}
          </select>
        </label>
      </div>
      {visible.length === 0 && <div className="quick-guide-empty">
        <h2>No guide found</h2>
        <p>Try another search or choose All categories.</p>
        <button type="button" className="quick-guide-secondary" onClick={() => { setQuery(''); setSection(''); }}>Clear filters</button>
      </div>}
      {visible.map(group => (
        <section className="quick-guide-group" key={group.title}>
          <div className="quick-guide-group-heading"><h2>{group.title}</h2><span>{group.entries.length} topics</span></div>
          <div className="quick-guide-grid">
            {group.entries.map(entry => {
              const count = Array.isArray(progress[entry.id]) ? progress[entry.id].length : 0;
              return (
                <button type="button" className="quick-guide-card" key={entry.id} onClick={() => setSelectedId(entry.id)}>
                  <span className="quick-guide-card-title">{entry.title}<ChevronRight size={18} /></span>
                  <span className="quick-guide-card-summary">{entry.summary}</span>
                  <span className="quick-guide-card-meta">{count === entry.steps.length ? 'Completed' : `${count} of ${entry.steps.length} steps read`}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {selected && <GuideDialog
        entry={selected}
        progress={progress}
        onToggleStep={toggleStep}
        onComplete={complete}
        onClose={() => setSelectedId(null)}
        onNavigate={setSelectedId}
        canOpen={canOpen}
        onOpenPage={onOpenPage}
      />}
    </div>
  );
}
