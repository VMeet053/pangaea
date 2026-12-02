import React, { useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import {
  LayoutDashboard, Users, FileText, Calendar, LogOut, History,
  UserPlus, Globe, Building2, Shield, Menu, User, Plane, FolderCheck,
  ClipboardList, HeartHandshake, CalendarClock, Award, Trash2, ChevronDown, ChevronRight, Activity, ShieldCheck, Bell, Settings2, GraduationCap, BookOpen
} from 'lucide-react';
import './Layout.css';
import logo from "../../../public/logo/PP.png"
import AppointmentReminder from './AppointmentReminder';
import EoiAlertReminder from './EoiAlertReminder';

export default function Layout() {
  const { user, logout, isCEO, isDirector, canEditLeads, hasPermission } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [eoiExpanded, setEoiExpanded] = useState(location.pathname.startsWith('/eoi'));
  const [leadsExpanded, setLeadsExpanded] = useState(location.pathname.startsWith('/leads') || location.pathname.startsWith('/client-leads'));

  useEffect(() => {
    if (location.pathname.startsWith('/eoi')) setEoiExpanded(true);
    if (location.pathname.startsWith('/leads') || location.pathname.startsWith('/client-leads')) setLeadsExpanded(true);
  }, [location.pathname]);

  useEffect(() => {
    axios.post('/api/audit-logs/page-view', { path: location.pathname }).catch(() => {});
  }, [location.pathname]);

  // Build nav items based on role
  const allNavItems = [
    {
      name: 'Dashboard',
      path: '/dashboard',
      icon: LayoutDashboard,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Immigration Pipeline',
      path: '/immigration',
      icon: Plane,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Appointments',
      path: '/appointments',
      icon: CalendarClock,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN', 'HR'],
    },
    {
      name: 'Client Portal',
      path: '/client-portal',
      icon: FolderCheck,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Leads',
      path: '/leads',
      icon: Users,
      children: [
        { name: 'All Leads', path: '/leads', icon: Users },
        { name: 'Client Leads', path: '/client-leads', icon: UserPlus },
      ],
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Admissions',
      path: '/admissions',
      icon: GraduationCap,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'TRA',
      path: '/leads?serviceType=TRA',
      icon: Award,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'EOI',
      path: '/eoi',
      icon: FileText,
      children: [
        { name: 'Overview', path: '/eoi', icon: Activity },
        { name: 'EOI Records', path: '/eoi/records', icon: ClipboardList },
        { name: 'Points & Evidence', path: '/eoi/points', icon: ShieldCheck },
        { name: 'Alerts & Tasks', path: '/eoi/alerts', icon: Bell },
        { name: 'Rules & Settings', path: '/eoi/rules', icon: Settings2 },
        { name: 'PDF Uploads', path: '/eoi/pdf-uploads', icon: FileText },
      ],
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Finance',
      path: '/finance',
      icon: FileText,
      roles: ['CEO', 'DIRECTOR'],
    },
    {
      name: 'Colleges & Courses',
      path: '/colleges-courses',
      icon: BookOpen,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Attendance',
      path: '/attendance',
      icon: Calendar,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Tasks',
      path: '/tasks',
      icon: ClipboardList,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Directors',
      path: '/directors',
      icon: Globe,
      roles: ['CEO'],
    },
    {
      name: 'Branches',
      path: '/branches',
      icon: Building2,
      roles: ['CEO', 'DIRECTOR'],
    },
    {
      name: 'Branch Admins',
      path: '/branch-admins',
      icon: Shield,
      roles: ['CEO', 'DIRECTOR'],
    },
    {
      name: 'Create Account',
      path: '/create-account',
      icon: UserPlus,
      roles: ['CEO', 'DIRECTOR'],
    },
    {
      name: 'HR Management',
      path: '/hr',
      icon: HeartHandshake,
      roles: ['CEO', 'DIRECTOR', 'HR'],
    },
    {
      name: 'Trash',
      path: '/trash',
      icon: Trash2,
      roles: ['CEO'],
    },
    {
      name: 'Activity Logs',
      path: '/activity-logs',
      icon: History,
      roles: ['CEO'],
    },
    {
      name: 'My Profile',
      path: '/profile',
      icon: User,
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN', 'HR'],
    },
  ];

  const navItems = allNavItems.filter(item => item.roles.includes(user?.role));

  // Role badge colour
  const roleBadge = {
    CEO: { bg: '#1e3a5f', color: '#bae6fd', label: 'C.E.O' },
    DIRECTOR: { bg: '#0369a1', color: '#e0f2fe', label: 'Director' },
    HR: { bg: '#be123c', color: '#ffe4e6', label: 'H.R. Manager' },
    BRANCH_ADMIN: { bg: '#0e7490', color: '#cffafe', label: 'Branch Admin' },
    ADMIN: { bg: '#0e7490', color: '#cffafe', label: 'Branch Admin' },
  }[user?.role] || { bg: '#475569', color: '#f1f5f9', label: user?.role };

  return (
    <div className="layout-container">

      {/* Mobile overlay */}
      <div
        className={`layout-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      ></div>

      {/* ─── Sidebar ─────────────────────────────────────────────────────────── */}
      <div className={`layout-sidebar ${sidebarOpen ? 'open' : ''}`}>

        {/* Logo */}
        <a
          href="https://pangaeapathways.com"
          target="_blank"
          rel="noreferrer"
          className="layout-logo-section"
          title="Open Pangaea Pathways website"
        >
          <div className="layout-logo-icon">
            <img src={logo} alt="Pangaea Pathways" />
          </div>
          <span className="layout-logo-text">
            PANGAEA PATHWAYS
          </span>
        </a>

        {/* Nav */}
        <nav className="layout-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isEoiRoute = location.pathname.startsWith('/eoi');
            const isTraRoute = new URLSearchParams(location.search).get('serviceType')?.toUpperCase() === 'TRA';
            const isActive = item.name === 'TRA'
              ? isTraRoute
              : item.name === 'EOI'
                ? isEoiRoute
              : item.name === 'Leads'
                ? (location.pathname.startsWith('/leads') && !isTraRoute) || location.pathname.startsWith('/client-leads')
                : location.pathname.startsWith(item.path);
            if (item.name === 'Leads') {
              const children = item.children.filter(child => child.path !== '/client-leads' || hasPermission('leads', 'list'));
              return <div key={item.name}>
                <div className={`layout-nav-link ${isActive ? 'active' : ''}`} style={{ width: '100%' }}>
                  <Link to={item.path} onClick={() => setSidebarOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 text-inherit no-underline"><Icon size={18} style={{ flexShrink: 0 }} /><span>{item.name}</span></Link>
                  <button type="button" aria-label={leadsExpanded ? 'Collapse Leads menu' : 'Expand Leads menu'} aria-expanded={leadsExpanded} onClick={() => setLeadsExpanded(value => !value)} className="rounded p-1 text-inherit hover:bg-white/10">{leadsExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                </div>
                {leadsExpanded && <div className="ml-3 mt-1 border-l border-slate-500/40 pl-2">{children.map(child => { const ChildIcon = child.icon; const childActive = child.path === '/leads' ? location.pathname.startsWith('/leads') && !isTraRoute : location.pathname === child.path || location.pathname.startsWith(`${child.path}/`); return <Link key={child.path} to={child.path} onClick={() => setSidebarOpen(false)} className={`layout-nav-link ${childActive ? 'active' : ''}`} style={{ padding: '0.52rem 0.7rem', fontSize: '0.8rem' }}><ChildIcon size={16} style={{ flexShrink: 0 }} /><span>{child.name}</span></Link>; })}</div>}
              </div>;
            }
            if (item.name === 'EOI') {
              return <div key={item.name}>
                <div className={`layout-nav-link ${isActive ? 'active' : ''}`} style={{ width: '100%' }}>
                  <Link to={item.path} onClick={() => setSidebarOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 text-inherit no-underline"><Icon size={18} style={{ flexShrink: 0 }} /><span>{item.name}</span></Link>
                  <button type="button" aria-label={eoiExpanded ? 'Collapse EOI menu' : 'Expand EOI menu'} aria-expanded={eoiExpanded} onClick={() => setEoiExpanded(value => !value)} className="rounded p-1 text-inherit hover:bg-white/10">{eoiExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                </div>
                {eoiExpanded && <div className="ml-3 mt-1 border-l border-slate-500/40 pl-2">{item.children.map(child => { const ChildIcon = child.icon; const childActive = child.path === '/eoi' ? location.pathname === '/eoi' : location.pathname === child.path; return <Link key={child.path} to={child.path} onClick={() => setSidebarOpen(false)} className={`layout-nav-link ${childActive ? 'active' : ''}`} style={{ padding: '0.52rem 0.7rem', fontSize: '0.8rem' }}><ChildIcon size={16} style={{ flexShrink: 0 }} />{child.name}</Link>; })}</div>}
              </div>;
            }
            return (
              <Link
                key={item.name}
                to={item.path}
                className={`layout-nav-link ${isActive ? 'active' : ''}`}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={18} style={{ flexShrink: 0 }} />
                {item.name}
                {/* Read-only badge for Branch Admin on Leads */}
                {item.path === '/leads' && !canEditLeads && (
                  <span style={{
                    marginLeft: 'auto', fontSize: '0.65rem', fontWeight: 600,
                    background: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)',
                    padding: '1px 6px', borderRadius: '20px',
                  }}>
                    View Only
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User Info + Logout */}
        <div className="layout-user-section">
          <div className="layout-user-card">
            <Link to="/profile" className="layout-user-info cursor-pointer hover:bg-slate-800/30 p-2 rounded-lg transition-colors -mx-2" onClick={() => setSidebarOpen(false)}>
              <div className="layout-user-avatar">
                {user?.name?.charAt(0)?.toUpperCase()}
              </div>
              <div className="layout-user-details">
                <div className="layout-user-name hover:text-sky-400 transition-colors">
                  {user?.name}
                </div>
                <div className="layout-user-email">
                  {user?.email}
                </div>
              </div>
            </Link>
            {/* Role + Country badge */}
            <div className="layout-badges">
              <span className="layout-badge" style={{ background: roleBadge.bg, color: roleBadge.color }}>
                <Shield size={9} />
                {roleBadge.label}
              </span>
              {user?.country && (
                <span className="layout-badge-country">
                  🌍 {user.country}
                </span>
              )}
              {isCEO && (
                <span className="layout-badge-country">
                  🌐 Global
                </span>
              )}
            </div>
          </div>

          <button
            onClick={logout}
            className="layout-logout-btn"
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </div>
      </div>

      {/* ─── Main Area ───────────────────────────────────────────────────────── */}
      <div className="layout-main-area">
        <AppointmentReminder />
        <EoiAlertReminder />
        {/* Top bar */}
        <header className="layout-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button className="layout-mobile-toggle" onClick={() => setSidebarOpen(true)}>
              <Menu size={24} />
            </button>
            <h2 className="layout-header-title">
              {location.pathname.startsWith('/eoi') ? `EOI${location.pathname === '/eoi' ? ' Overview' : ` · ${location.pathname.split('/')[2]?.replace(/-/g, ' ') || 'PDF uploads'}`}` : location.pathname.split('/')[1]?.replace(/-/g, ' ') || 'Dashboard'}
            </h2>
          </div>
          <div className="layout-header-right">
            {/* Scope indicator */}
            <span className="layout-scope-indicator">
              {isCEO ? '🌐 Global Access' : `🌍 ${user?.country || 'Unknown Country'}`}
            </span>
          </div>
        </header>

        {/* Page content */}
        <main className="layout-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
