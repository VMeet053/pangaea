import React, { useEffect, useRef, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import {
  LayoutDashboard, Users, FileText, Calendar, LogOut, History,
  UserPlus, Globe, Building2, Shield, Menu, User, Plane, FolderCheck,
  ClipboardList, HeartHandshake, CalendarClock, Award, Trash2, ChevronDown, ChevronRight, Activity, ShieldCheck, Bell, Settings2, GraduationCap, BookOpen, Megaphone, Video, Link2, ExternalLink
} from 'lucide-react';
import './Layout.css';
import logo from "../../../public/logo/PP.png"
import AppointmentReminder from './AppointmentReminder';
import EoiAlertReminder from './EoiAlertReminder';
import DocumentExpiryReminder from './DocumentExpiryReminder';

const isWindowsPlatform = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || navigator.platform || '');
const stickyNotesUrl = isWindowsPlatform ? 'pangaea-sticky-notes:' : 'https://www.onenote.com/stickynotes';

const SHORTCUTS = [
  { name: 'Gmail', url: 'https://mail.google.com/', icon: '/shortcut-icons/gmail.svg' },
  { name: 'Google Docs', url: 'https://docs.google.com/document/u/0/', icon: '/shortcut-icons/google-docs.svg' },
  { name: 'Google Sheets', url: 'https://docs.google.com/spreadsheets/u/0/', icon: '/shortcut-icons/google-sheets.svg' },
  { name: 'Google Slides', url: 'https://docs.google.com/presentation/u/0/', icon: '/shortcut-icons/google-slides.svg' },
  { name: 'Sticky Notes', url: stickyNotesUrl, icon: '/shortcut-icons/sticky-notes.svg' },
  { name: 'Google Drive', url: 'https://drive.google.com/drive/u/0/', icon: '/shortcut-icons/google-drive.svg' },
  { name: 'ChatGPT', url: 'https://chatgpt.com/', icon: '/shortcut-icons/chatgpt.svg' },
  { name: 'Claude AI', url: 'https://claude.ai/', icon: '/shortcut-icons/claude.svg' },
  { name: 'Zoom', url: 'https://app.zoom.us/wc', icon: '/shortcut-icons/zoom.svg' },
  { name: 'Google Meet', url: 'https://meet.google.com/', icon: '/shortcut-icons/google-meet.svg' },
];

const USEFUL_LINK_GROUPS = [
  {
    title: 'Australian government departments',
    links: [
      { name: 'ImmiAccount login', url: 'https://online.immi.gov.au/lusc/login' },
      { name: 'VFS Global · Australia visa (India)', url: 'https://visa.vfsglobal.com/aus/en/ind/login' },
      { name: 'AustLII · Migration case law search', url: 'https://www.austlii.edu.au/cgi-bin/sinosrch.cgi?method=auto;meta=%2Fau;query=title(migration);results=20;rank=on;callback=on;mask_path=au%2Fcases%2Fcth%2FARTA;view=date;submit=Search;sfield=full' },
      { name: 'Department of Home Affairs', url: 'https://www.homeaffairs.gov.au/' },
      { name: 'Australian Federal Police (AFP)', url: 'https://www.afp.gov.au/' },
      { name: 'Skilled occupation list', url: 'https://immi.homeaffairs.gov.au/visas/working-in-australia/skill-occupation-list' },
      { name: 'Global visa processing times', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-processing-times/global-visa-processing-times' },
      { name: 'Home Affairs complaints and feedback', url: 'https://www.homeaffairs.gov.au/help-and-support/departmental-forms/online-forms/complaints-compliments-and-suggestions' },
    ],
  },
  {
    title: 'Indian government links',
    links: [
      { name: 'Passport Seva', url: 'https://www.passportindia.gov.in/psp' },
      { name: 'VFS Global · Australia visa (India)', url: 'https://visa.vfsglobal.com/aus/en/ind/login' },
    ],
  },
];

export default function Layout() {
  const { user, logout, isCEO, isMasterAdmin, canEditLeads, hasPermission } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [eoiExpanded, setEoiExpanded] = useState(location.pathname.startsWith('/eoi'));
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [usefulLinksOpen, setUsefulLinksOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [announcementUnreadCount, setAnnouncementUnreadCount] = useState(0);
  const shortcutsRef = useRef(null);
  const usefulLinksRef = useRef(null);
  const profileMenuRef = useRef(null);
  const canSeeAnnouncements = !isMasterAdmin && hasPermission('announcements', 'list');

  useEffect(() => {
    if (location.pathname.startsWith('/eoi')) setEoiExpanded(true);
  }, [location.pathname]);

  useEffect(() => {
    setProfileMenuOpen(false);
    setShortcutsOpen(false);
    setUsefulLinksOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!shortcutsOpen) return undefined;
    const closeOnOutsideClick = event => {
      if (!shortcutsRef.current?.contains(event.target)) setShortcutsOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') setShortcutsOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('touchstart', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('touchstart', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [shortcutsOpen]);

  useEffect(() => {
    if (!usefulLinksOpen) return undefined;
    const closeOnOutsideClick = event => {
      if (!usefulLinksRef.current?.contains(event.target)) setUsefulLinksOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') setUsefulLinksOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('touchstart', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('touchstart', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [usefulLinksOpen]);

  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const closeOnOutsideClick = event => {
      if (!profileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('touchstart', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('touchstart', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    axios.post('/api/audit-logs/page-view', { path: location.pathname }).catch(() => {});
  }, [location.pathname]);

  useEffect(() => {
    if (!user?._id || !canSeeAnnouncements) {
      setAnnouncementUnreadCount(0);
      return undefined;
    }
    let active = true;
    const refreshUnreadCount = () => {
      axios.get('/api/announcements/unread-count')
        .then(response => { if (active) setAnnouncementUnreadCount(Number(response.data?.count) || 0); })
        .catch(() => {});
    };
    refreshUnreadCount();
    const interval = window.setInterval(refreshUnreadCount, 30000);
    window.addEventListener('announcements:updated', refreshUnreadCount);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('announcements:updated', refreshUnreadCount);
    };
  }, [user?._id, canSeeAnnouncements]);

  const handleLogout = () => {
    setProfileMenuOpen(false);
    logout().catch(() => {});
  };

  // Build nav items based on role
  const allNavItems = [
    {
      name: 'Dashboard',
      path: '/dashboard',
      icon: LayoutDashboard,
      module: 'dashboard',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Immigration Pipeline',
      path: '/immigration',
      icon: Plane,
      module: 'immigration',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Appointments',
      path: '/appointments',
      icon: CalendarClock,
      module: 'appointments',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN', 'HR'],
    },
    {
      name: 'Client Portal',
      path: '/client-portal',
      icon: FolderCheck,
      module: 'client_portal',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Leads',
      path: '/leads',
      icon: Users,
      module: 'leads',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Admissions',
      path: '/admissions',
      icon: GraduationCap,
      module: 'admissions',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Passport Expiry',
      path: '/passport-expiry',
      icon: CalendarClock,
      module: 'passport_expiry',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Visa Expiry',
      path: '/visa-expiry',
      icon: Plane,
      module: 'visa_expiry',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Skill Assessment',
      path: '/skill-assessment',
      icon: Award,
      module: 'skill_assessment',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'TRA',
      path: '/leads?serviceType=TRA',
      icon: Award,
      module: 'tra',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'EOI',
      path: '/eoi',
      icon: FileText,
      module: 'eoi',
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
      module: 'finance',
      roles: ['CEO', 'DIRECTOR'],
    },
    {
      name: 'Vevo',
      path: '/vevo',
      icon: Video,
      module: 'vevo',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN', 'HR'],
    },
    {
      name: 'Colleges & Courses',
      path: '/colleges-courses',
      icon: BookOpen,
      module: 'colleges',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Attendance',
      path: '/attendance',
      icon: Calendar,
      module: 'attendance',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Tasks',
      path: '/tasks',
      icon: ClipboardList,
      module: 'tasks',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'Announcements',
      path: '/announcements',
      icon: Megaphone,
      module: 'announcements',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN', 'HR'],
    },
    {
      name: 'Directors',
      path: '/directors',
      icon: Globe,
      module: 'team',
      roles: ['CEO'],
    },
    {
      name: 'Branches',
      path: '/branches',
      icon: Building2,
      module: 'branches',
      roles: ['CEO', 'DIRECTOR'],
    },
    {
      name: 'Branch Admins',
      path: '/branch-admins',
      icon: Shield,
      module: 'team',
      roles: ['CEO', 'DIRECTOR'],
    },
    {
      name: 'Create Account',
      path: '/create-account',
      icon: UserPlus,
      roles: ['CEO', 'DIRECTOR'],
    },
    {
      name: 'Master Admin',
      path: '/access-control',
      icon: ShieldCheck,
      roles: ['CEO'],
      masterAdminOnly: true,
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
      module: 'trash',
      roles: ['CEO'],
    },
    {
      name: 'Activity Logs',
      path: '/activity-logs',
      icon: History,
      module: 'activity_logs',
      roles: ['CEO'],
    },
  ];

  const navItems = isMasterAdmin
    ? allNavItems.filter(item => item.masterAdminOnly)
    : allNavItems.filter(item => {
      if (item.masterAdminOnly) return false;
      const roleAllows = item.roles.includes(user?.role);
      const customRoleAllows = Boolean(user?.accessRoleId && item.module && hasPermission(item.module, 'list'));
      return customRoleAllows || (roleAllows && (!item.module || hasPermission(item.module, 'list')));
    });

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
              : item.name === 'Skill Assessment'
                ? location.pathname === '/skill-assessment' || location.pathname.startsWith('/skill-assessment/')
                : item.name === 'EOI'
                  ? isEoiRoute
                  : item.name === 'Leads'
                    ? location.pathname.startsWith('/leads') && !isTraRoute
                    : location.pathname.startsWith(item.path);
            if (item.name === 'EOI') {
              return <div key={item.name}>
                <div className={`layout-nav-link ${isActive ? 'active' : ''}`} style={{ width: '100%' }}>
                  <Link to={item.path} onClick={() => setSidebarOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 text-inherit no-underline"><Icon size={18} style={{ flexShrink: 0 }} /><span>{item.name}</span></Link>
                  <button type="button" aria-label={eoiExpanded ? 'Collapse EOI menu' : 'Expand EOI menu'} aria-expanded={eoiExpanded} onClick={() => setEoiExpanded(value => !value)} className="rounded p-1 text-inherit hover:bg-white/10">{eoiExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                </div>
                {eoiExpanded && <div className="ml-3 mt-1 border-l border-slate-500/40 pl-2">{item.children.map(child => { const ChildIcon = child.icon; const childActive = child.path === '/eoi' ? location.pathname === '/eoi' : location.pathname === child.path; return <Link key={child.path} to={child.path} onClick={() => setSidebarOpen(false)} className={`layout-nav-link ${childActive ? 'active' : ''}`} style={{ padding: '0.52rem 0.7rem', fontSize: '0.8rem' }}><ChildIcon size={16} style={{ flexShrink: 0 }} />{child.name}</Link>; })}</div>}
              </div>;
            }
            if (item.masterAdminOnly) {
              const selectedTab = new URLSearchParams(location.search).get('tab');
              return <div key={item.name}>
                <Link to="/access-control?tab=roles" className={`layout-nav-link ${isActive && selectedTab !== 'users' ? 'active' : ''}`} onClick={() => setSidebarOpen(false)}>
                  <Icon size={18} style={{ flexShrink: 0 }} />
                  <span>{item.name}</span>
                </Link>
                <Link to="/access-control?tab=users" className={`layout-nav-link ${selectedTab === 'users' ? 'active' : ''}`} onClick={() => setSidebarOpen(false)} style={{ marginLeft: '0.75rem', paddingLeft: '1.9rem', fontSize: '0.85rem' }}>
                  <Users size={17} style={{ flexShrink: 0 }} />
                  <span>Users</span>
                </Link>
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
                {item.path === '/announcements' && announcementUnreadCount > 0 && (
                  <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold leading-none text-white" aria-label={`${announcementUnreadCount} unread announcements`}>
                    {announcementUnreadCount > 99 ? '99+' : announcementUnreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>


      </div>

      {/* ─── Main Area ───────────────────────────────────────────────────────── */}
      <div className="layout-main-area">
        {!isMasterAdmin && <AppointmentReminder />}
        {!isMasterAdmin && <EoiAlertReminder />}
        {!isMasterAdmin && <DocumentExpiryReminder />}
        {/* Top bar */}
        <header className="layout-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button className="layout-mobile-toggle" onClick={() => setSidebarOpen(true)}>
              <Menu size={24} />
            </button>
            <h2 className="layout-header-title">
              {isMasterAdmin && location.pathname === '/access-control' ? 'Roles & Users' : location.pathname.startsWith('/eoi') ? `EOI${location.pathname === '/eoi' ? ' Overview' : ` · ${location.pathname.split('/')[2]?.replace(/-/g, ' ') || 'PDF uploads'}`}` : location.pathname.split('/')[1]?.replace(/-/g, ' ') || 'Dashboard'}
            </h2>
          </div>
          <div className="layout-header-right">
            {!isMasterAdmin && <span className="layout-scope-indicator">
              <Globe size={14} aria-hidden="true" />
              {isCEO ? 'Global Access' : user?.country || 'Unknown Country'}
            </span>}
            {!isMasterAdmin && <div className="layout-useful-links-menu" ref={usefulLinksRef}>
              <button
                type="button"
                className="layout-shortcut-trigger"
                aria-label="Open useful links"
                title="Useful links"
                aria-haspopup="menu"
                aria-expanded={usefulLinksOpen}
                onClick={() => {
                  setShortcutsOpen(false);
                  setUsefulLinksOpen(open => !open);
                }}
              >
                <Link2 size={19} aria-hidden="true" />
              </button>
              {usefulLinksOpen && <div className="layout-useful-links-dropdown" role="menu" aria-label="Useful links">
                {USEFUL_LINK_GROUPS.map(group => (
                  <section key={group.title} className="layout-useful-link-group">
                    <h3 className="layout-useful-link-heading">{group.title}</h3>
                    <div className="layout-useful-link-list">
                      {group.links.map(item => (
                        <a
                          key={`${group.title}-${item.name}`}
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          role="menuitem"
                          className="layout-useful-link"
                          onClick={() => setUsefulLinksOpen(false)}
                        >
                          <span>{item.name}</span>
                          <ExternalLink size={14} aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  </section>
                ))}
              </div>}
            </div>}
            {!isMasterAdmin && <div className="layout-shortcut-menu" ref={shortcutsRef}>
              <button
                type="button"
                className="layout-shortcut-trigger"
                aria-label="Open shortcuts"
                title="Shortcuts"
                aria-haspopup="menu"
                aria-expanded={shortcutsOpen}
                onClick={() => {
                  setUsefulLinksOpen(false);
                  setShortcutsOpen(open => !open);
                }}
              >
                <svg width="19" height="19" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="layout-shortcut-grid-icon">
                  {[2, 8, 14].flatMap(y => [2, 8, 14].map(x => <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" rx="1" />))}
                </svg>
              </button>
              {shortcutsOpen && <div className="layout-shortcut-dropdown" role="menu" aria-label="Shortcuts">
                <div className="layout-shortcut-heading">Shortcuts</div>
                <div className="layout-shortcut-grid">
                  {SHORTCUTS.map(shortcut => (
                    <a
                      key={shortcut.name}
                      href={shortcut.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      role="menuitem"
                      className="layout-shortcut-item"
                      onClick={() => setShortcutsOpen(false)}
                    >
                      <img src={shortcut.icon} className="layout-shortcut-icon" alt="" aria-hidden="true" />
                      <span>{shortcut.name}</span>
                    </a>
                  ))}
                </div>
                {isWindowsPlatform && <p className="layout-shortcut-setup">
                  Download and run this setup once to open the Sticky Notes desktop app.{' '}
                  <a href="/shortcut-installers/Install-StickyNotesLauncher.ps1" download>Download setup</a>
                </p>}
              </div>}
            </div>}
            {!isMasterAdmin && canSeeAnnouncements && <Link
              to="/announcements"
              className="layout-announcement-trigger"
              aria-label={announcementUnreadCount > 0 ? `Announcements, ${announcementUnreadCount} unread` : 'Announcements'}
              title="Announcements"
            >
              <Megaphone size={19} aria-hidden="true" />
              {announcementUnreadCount > 0 && (
                <span className="layout-announcement-count" aria-hidden="true">
                  {announcementUnreadCount > 99 ? '99+' : announcementUnreadCount}
                </span>
              )}
            </Link>}
            <div className="layout-profile-menu" ref={profileMenuRef}>
              <button
                type="button"
                className="layout-profile-trigger"
                aria-label="Open profile menu"
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                onClick={() => setProfileMenuOpen(open => !open)}
              >
                {user?.hasProfilePhoto ? (
                  <img src={`/api/users/me/photo?v=${encodeURIComponent(user.profilePhotoUpdatedAt || '')}`} alt="" />
                ) : <User size={19} />}
              </button>
              {profileMenuOpen && <div className="layout-profile-dropdown" role="menu">
                <div className="layout-profile-heading">
                  <span className="layout-profile-name">{user?.name || 'My account'}</span>
                  {user?.email && <span className="layout-profile-email">{user.email}</span>}
                </div>
                <Link to="/profile" role="menuitem" onClick={() => setProfileMenuOpen(false)} className="layout-profile-menu-item">
                  <User size={16} />My Profile
                </Link>
                <button type="button" role="menuitem" onClick={handleLogout} className="layout-profile-menu-item layout-profile-logout">
                  <LogOut size={16} />Log Out
                </button>
              </div>}
            </div>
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
