import React, { useEffect, useRef, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import axios from 'axios';
import { getCurrentFinancialYear, useAuth } from '../lib/AuthContext';
import { languageOptions, setLanguage, translateUi, useLanguage } from '../lib/uiLanguage.js';
import {
  LayoutDashboard, Users, FileText, Calendar, LogOut, History, Check, Crown, Sun, Moon, Languages,
  UserPlus, Globe, Building2, Shield, Menu, User, Plane, FolderCheck, BookOpenText,
  ClipboardList, HeartHandshake, CalendarClock, Award, Trash2, ChevronDown, ChevronRight, Activity, ShieldCheck, Bell, Settings2, GraduationCap, BookOpen, Megaphone, Link2, MessageCircle, Sparkles, Search
} from 'lucide-react';
import './Layout.css';
import logo from "../../../public/logo/PP.png"
import AppointmentReminder from './AppointmentReminder';
import EoiAlertReminder from './EoiAlertReminder';
import DocumentExpiryReminder from './DocumentExpiryReminder';

const QuickGuideOverlay = React.lazy(() => import('./QuickGuideOverlay'));

const isWindowsPlatform = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || navigator.platform || '');
const stickyNotesUrl = isWindowsPlatform ? 'pangaea-sticky-notes:' : 'https://www.onenote.com/stickynotes';

const SHORTCUTS = [
  { name: 'VEVO', url: 'https://online.immi.gov.au/evo/firstParty?actionType=query', icon: '/shortcut-icons/vevo.svg' },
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

export default function Layout() {
  const { user, logout, isCEO, isMasterAdmin, canEditLeads, hasPermission, accessibleBranches, activeBranchId, switchActiveBranch, financialYear, switchFinancialYear } = useAuth();
  const location = useLocation();
  const pageTitle = location.pathname === '/dashboard'
    ? 'Welcome back, Pangaea Pathways'
    : isMasterAdmin && location.pathname === '/access-control'
      ? 'Roles & Users'
      : location.pathname === '/executive/leadership'
        ? 'Executive'
      : location.pathname === '/tra' || location.pathname.startsWith('/tra/')
        ? 'TRA'
      : location.pathname === '/chat'
        ? 'Chat'
      : location.pathname.startsWith('/eoi')
        ? `EOI${location.pathname === '/eoi' ? ' Overview' : ` - ${location.pathname.split('/')[2]?.replace(/-/g, ' ') || 'PDF uploads'}`}`
        : location.pathname.split('/')[1]?.replace(/-/g, ' ') || 'Dashboard';
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const language = useLanguage();
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  useEffect(() => {
    const syncTheme = event => {
      if (event.key !== 'crm-theme' && event.key !== null) return;
      const nextTheme = event.newValue === 'dark' ? 'dark' : 'light';
      document.documentElement.dataset.theme = nextTheme;
      setTheme(nextTheme);
    };
    window.addEventListener('storage', syncTheme);
    return () => window.removeEventListener('storage', syncTheme);
  }, []);
  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = nextTheme;
    setTheme(nextTheme);
    try { localStorage.setItem('crm-theme', nextTheme); } catch { /* Theme still applies to this tab. */ }
  };
  const [eoiExpanded, setEoiExpanded] = useState(location.pathname.startsWith('/eoi'));
  const [leadsExpanded, setLeadsExpanded] = useState(location.pathname.startsWith('/leads') || location.pathname.startsWith('/client-leads'));
  const [financeExpanded, setFinanceExpanded] = useState(location.pathname.startsWith('/finance'));
  const [eligibilityExpanded, setEligibilityExpanded] = useState(location.pathname.startsWith('/eligibility-check'));
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [branchSwitcherOpen, setBranchSwitcherOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [announcementUnreadCount, setAnnouncementUnreadCount] = useState(0);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const shortcutsRef = useRef(null);
  const branchSwitcherRef = useRef(null);
  const branchSwitcherTriggerRef = useRef(null);
  const branchSwitcherMenuRef = useRef(null);
  const profileMenuRef = useRef(null);
  const canSeeAnnouncements = !isMasterAdmin && hasPermission('announcements', 'list');
  const activeBranch = accessibleBranches.find(branch => String(branch._id) === String(activeBranchId));
  const canSwitchBranches = accessibleBranches.length > 1 || isCEO;
  const branchOptions = [
    ...(isCEO ? [{ id: '', name: 'All branches', detail: 'Global access' }] : []),
    ...accessibleBranches.map(branch => ({
      id: String(branch._id),
      name: branch.name || 'Unnamed branch',
      detail: [branch.city, branch.country].filter(Boolean).join(' · '),
    })),
  ];
  const currentFinancialYearStart = Number(getCurrentFinancialYear().slice(0, 4));
  const financialYearOptions = Array.from({ length: 9 }, (_, index) => {
    const startYear = currentFinancialYearStart - index;
    return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
  });

  const handleBranchMenuKeyDown = event => {
    const options = Array.from(branchSwitcherMenuRef.current?.querySelectorAll('[role="menuitemradio"]') || []);
    if (!options.length) return;
    const currentIndex = options.indexOf(document.activeElement);
    let nextIndex = null;
    if (event.key === 'ArrowDown') nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % options.length;
    if (event.key === 'ArrowUp') nextIndex = currentIndex < 0 ? options.length - 1 : (currentIndex - 1 + options.length) % options.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = options.length - 1;
    if (nextIndex !== null && options.length) {
      event.preventDefault();
      options[nextIndex].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setBranchSwitcherOpen(false);
      branchSwitcherTriggerRef.current?.focus();
    }
  };

  useEffect(() => {
    if (location.pathname.startsWith('/eoi')) setEoiExpanded(true);
    if (location.pathname.startsWith('/leads') || location.pathname.startsWith('/client-leads')) setLeadsExpanded(true);
    if (location.pathname.startsWith('/finance')) setFinanceExpanded(true);
    if (location.pathname.startsWith('/eligibility-check')) setEligibilityExpanded(true);
  }, [location.pathname]);

  useEffect(() => {
    setProfileMenuOpen(false);
    setShortcutsOpen(false);
    setBranchSwitcherOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!branchSwitcherOpen) return undefined;
    const closeOnOutsideClick = event => {
      if (!branchSwitcherRef.current?.contains(event.target)) setBranchSwitcherOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') {
        setBranchSwitcherOpen(false);
        branchSwitcherTriggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('touchstart', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('touchstart', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [branchSwitcherOpen]);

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
      if (document.visibilityState === 'hidden') return;
      axios.get('/api/announcements/unread-count')
        .then(response => { if (active) setAnnouncementUnreadCount(Number(response.data?.count) || 0); })
        .catch(() => {});
    };
    refreshUnreadCount();
    const interval = window.setInterval(refreshUnreadCount, 30000);
    window.addEventListener('announcements:updated', refreshUnreadCount);
    document.addEventListener('visibilitychange', refreshUnreadCount);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('announcements:updated', refreshUnreadCount);
      document.removeEventListener('visibilitychange', refreshUnreadCount);
    };
  }, [user?._id, canSeeAnnouncements]);

  useEffect(() => {
    if (!user?._id) {
      setChatUnreadCount(0);
      return undefined;
    }
    let active = true;
    const refreshUnreadCount = () => {
      if (document.visibilityState === 'hidden') return;
      axios.get('/api/chat/unread-count', { withCredentials: true })
        .then(response => { if (active) setChatUnreadCount(Number(response.data?.count) || 0); })
        .catch(() => {});
    };
    refreshUnreadCount();
    const interval = window.setInterval(refreshUnreadCount, 30000);
    window.addEventListener('chat:updated', refreshUnreadCount);
    window.addEventListener('focus', refreshUnreadCount);
    document.addEventListener('visibilitychange', refreshUnreadCount);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('chat:updated', refreshUnreadCount);
      window.removeEventListener('focus', refreshUnreadCount);
      document.removeEventListener('visibilitychange', refreshUnreadCount);
    };
  }, [user?._id]);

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
      name: 'Chat',
      path: '/chat',
      icon: MessageCircle,
      module: 'chat',
      chatAvailable: true,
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
      name: 'Skills assessment',
      path: '/skill-assessment',
      icon: Award,
      module: 'skill_assessment',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'],
    },
    {
      name: 'TRA',
      path: '/tra',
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
      children: [
        { name: 'Payment Scheduler', path: '/finance/payment-scheduler', icon: CalendarClock },
        { name: 'Refund', path: '/finance/refunds', icon: History },
      ],
      roles: ['CEO', 'DIRECTOR'],
    },
    {
      name: 'Useful Links',
      path: '/useful-links',
      icon: Link2,
      module: 'useful_links',
      roles: ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN', 'HR'],
    },
    {
      name: 'IMP FORMS',
      path: '/imp-forms',
      icon: FileText,
      module: 'imp_forms',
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
      name: 'Eligibility Check',
      path: '/eligibility-check',
      icon: ShieldCheck,
      module: 'eligibility_check',
      children: [
        { name: 'AI Eligibility', path: '/eligibility-check/ai', icon: Sparkles },
        { name: 'Course Finder', path: '/eligibility-check/course-finder', icon: Search },
      ],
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
      name: 'Company Tree',
      path: '/executive',
      icon: Award,
      module: 'executive',
      executiveAvailable: true,
    },
    {
      name: 'Executive',
      path: '/executive/leadership',
      icon: Crown,
      module: 'executive',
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
      module: 'team',
      permissionAction: 'entry',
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
      module: 'hr',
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
    {
      name: 'Quick Guide',
      path: '/quick-guide',
      icon: BookOpenText,
      guideAvailable: true,
    },
  ];

  const navItems = isMasterAdmin
    ? allNavItems.filter(item => item.masterAdminOnly || item.chatAvailable || item.guideAvailable)
    : allNavItems.filter(item => {
      if (item.masterAdminOnly) return false;
      // A user-specific permission matrix is the authority for assigned roles;
      // the legacy role list only applies to accounts without custom access.
      const roleAllows = user?.accessRoleId || !item.roles || item.roles.includes(user?.role);
      const requiredAction = item.permissionAction || 'list';
      return roleAllows && (!item.module || hasPermission(item.module, requiredAction));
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
            if (item.guideAvailable && isMasterAdmin) {
              return <button key={item.path} type="button" className="layout-nav-link" style={{ width: '100%' }}
                onClick={() => { setSidebarOpen(false); setGuideOpen(true); }}>
                <Icon size={18} style={{ flexShrink: 0 }} />{item.name}
              </button>;
            }
            const isEoiRoute = location.pathname.startsWith('/eoi');
            const isTraRoute = location.pathname === '/tra' || location.pathname.startsWith('/tra/');
            const isActive = item.name === 'Company Tree'
              ? location.pathname === '/executive'
              : item.name === 'Executive'
                ? location.pathname.startsWith('/executive/leadership')
              : item.name === 'TRA'
              ? isTraRoute
              : item.name === 'Skills assessment'
                ? location.pathname === '/skill-assessment' || location.pathname.startsWith('/skill-assessment/')
                : item.name === 'EOI'
                  ? isEoiRoute
                  : item.name === 'Leads'
                    ? (location.pathname.startsWith('/leads') && !isTraRoute) || location.pathname.startsWith('/client-leads')
                    : location.pathname.startsWith(item.path);
            if (item.name === 'Leads') {
              return <div key={item.name}>
                <div className={`layout-nav-link ${isActive ? 'active' : ''}`} style={{ width: '100%' }}>
                  <Link to={item.path} onClick={() => setSidebarOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 text-inherit no-underline"><Icon size={18} style={{ flexShrink: 0 }} /><span>{item.name}</span></Link>
                  <button type="button" aria-label={leadsExpanded ? 'Collapse Leads menu' : 'Expand Leads menu'} aria-expanded={leadsExpanded} onClick={() => setLeadsExpanded(value => !value)} className="rounded p-1 text-inherit hover:bg-white/10">{leadsExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                </div>
                {leadsExpanded && <div className="ml-3 mt-1 border-l border-slate-500/40 pl-2">{item.children.map(child => {
                  const ChildIcon = child.icon;
                  const quickPath = location.pathname.startsWith('/client-leads/quick');
                  const childActive = child.path === '/leads'
                    ? location.pathname === '/leads' && !isTraRoute
                    : !quickPath && (location.pathname === child.path || location.pathname.startsWith(`${child.path}/`));
                  return <React.Fragment key={child.path}>
                    <Link to={child.path} onClick={() => setSidebarOpen(false)} className={`layout-nav-link ${childActive ? 'active' : ''}`} style={{ padding: '0.52rem 0.7rem', fontSize: '0.8rem' }}><ChildIcon size={16} style={{ flexShrink: 0 }} />{child.name}</Link>
                    {child.path === '/client-leads' && (hasPermission('leads', 'entry') || hasPermission('leads', 'list')) && <>
                      <Link to={hasPermission('leads', 'entry') ? '/client-leads/quick' : '/client-leads/quick/list'} onClick={() => setSidebarOpen(false)} className={`layout-nav-link ${quickPath ? 'active' : ''}`} style={{ padding: '0.52rem 0.7rem', fontSize: '0.8rem' }}><UserPlus size={16} style={{ flexShrink: 0 }} />Quick Lead</Link>
                    </>}
                  </React.Fragment>;
                })}</div>}
              </div>;
            }
            if (item.name === 'Finance') {
              return <div key={item.name}>
                <div className={`layout-nav-link ${location.pathname.startsWith('/finance') ? 'active' : ''}`} style={{ width: '100%' }}>
                  <Link to={item.path} onClick={() => setSidebarOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 text-inherit no-underline"><Icon size={18} style={{ flexShrink: 0 }} />{item.name}</Link>
                  <button type="button" aria-label={financeExpanded ? 'Collapse Finance menu' : 'Expand Finance menu'} aria-expanded={financeExpanded} onClick={() => setFinanceExpanded(value => !value)} className="rounded p-1 text-inherit hover:bg-white/10">{financeExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                </div>
                {financeExpanded && <div className="ml-3 mt-1 border-l border-slate-500/40 pl-2">{item.children.map(child => {
                  const ChildIcon = child.icon;
                  return <Link key={child.path} to={child.path} onClick={() => setSidebarOpen(false)} className={`layout-nav-link ${location.pathname === child.path ? 'active' : ''}`} style={{ padding: '0.52rem 0.7rem', fontSize: '0.8rem' }}><ChildIcon size={16} style={{ flexShrink: 0 }} />{child.name}</Link>;
                })}</div>}
              </div>;
            }
            if (item.name === 'Eligibility Check') {
              return <div key={item.name}>
                <div className={`layout-nav-link ${location.pathname.startsWith(item.path) ? 'active' : ''}`} style={{ width: '100%' }}>
                  <Link to={item.path} onClick={() => setSidebarOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 text-inherit no-underline"><Icon size={18} style={{ flexShrink: 0 }} />{item.name}</Link>
                  <button type="button" aria-label={eligibilityExpanded ? 'Collapse Eligibility Check menu' : 'Expand Eligibility Check menu'} aria-expanded={eligibilityExpanded} onClick={() => setEligibilityExpanded(value => !value)} className="rounded p-1 text-inherit hover:bg-white/10">{eligibilityExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                </div>
                {eligibilityExpanded && <div className="ml-3 mt-1 border-l border-slate-500/40 pl-2">{item.children.map(child => {
                  const ChildIcon = child.icon;
                  return <Link key={child.path} to={child.path} onClick={() => setSidebarOpen(false)} className={`layout-nav-link ${location.pathname === child.path ? 'active' : ''}`} style={{ padding: '0.52rem 0.7rem', fontSize: '0.8rem' }}><ChildIcon size={16} style={{ flexShrink: 0 }} />{child.name}</Link>;
                })}</div>}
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
                aria-label={item.chatAvailable && chatUnreadCount > 0 ? `Chat, ${chatUnreadCount} unread messages` : undefined}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={18} style={{ flexShrink: 0 }} />
                {item.name}
                {item.chatAvailable && chatUnreadCount > 0 && (
                  <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold leading-none text-white" aria-hidden="true">
                    {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                  </span>
                )}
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
            <button
              type="button"
              className="layout-mobile-toggle"
              aria-label="Open navigation menu"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={24} />
            </button>
            <h2 className="layout-header-title">
              {pageTitle}
            </h2>
          </div>
          <div className="layout-header-right">
            <div className="layout-financial-year-switcher">
              <span className="layout-financial-year-icon" aria-hidden="true"><Calendar size={16} /></span>
              <label className="layout-financial-year-copy">
                <span className="layout-financial-year-label">FINANCIAL YEAR</span>
                <select
                  aria-label="Select financial year"
                  value={financialYear || 'all'}
                  onChange={event => switchFinancialYear(event.target.value)}
                >
                  {financialYearOptions.map(year => {
                    const startYear = Number(year.slice(0, 4));
                    const endYear = (startYear + 1) % 100;
                    return <option key={year} value={year}>FY {startYear}–{String(endYear).padStart(2, '0')}</option>;
                  })}
                  <option value="all">All years</option>
                </select>
              </label>
            </div>
            <div className={`layout-branch-switcher${branchSwitcherOpen ? ' is-open' : ''}`} ref={branchSwitcherRef}>
              <span className="layout-branch-switcher-icon" aria-hidden="true">
                {activeBranch ? <Building2 size={16} /> : <Globe size={16} />}
              </span>
              <div className="layout-branch-switcher-copy">
                <span className="layout-branch-switcher-label">{activeBranch ? 'ACTIVE BRANCH' : isCEO ? 'GLOBAL ACCESS' : 'BRANCH ACCESS'}</span>
                <span className="layout-branch-switcher-name">
                  {activeBranch ? [activeBranch.name, activeBranch.city, activeBranch.country].filter(Boolean).join(' · ') : isCEO ? 'All branches' : user?.country || 'Unknown Country'}
                </span>
              </div>
              {canSwitchBranches && <button
                ref={branchSwitcherTriggerRef}
                type="button"
                className="layout-branch-switcher-trigger"
                aria-label="Change active branch"
                aria-haspopup="menu"
                aria-expanded={branchSwitcherOpen}
                aria-controls="layout-branch-switcher-menu"
                onClick={() => {
                  const shouldOpen = !branchSwitcherOpen;
                  setBranchSwitcherOpen(shouldOpen);
                  if (shouldOpen) {
                    window.requestAnimationFrame(() => {
                      const selectedOption = branchSwitcherMenuRef.current?.querySelector('[aria-checked="true"]');
                      (selectedOption || branchSwitcherMenuRef.current?.querySelector('[role="menuitemradio"]'))?.focus();
                    });
                  }
                }}
                onKeyDown={event => {
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  setBranchSwitcherOpen(true);
                  window.requestAnimationFrame(() => {
                    const options = branchSwitcherMenuRef.current?.querySelectorAll('[role="menuitemradio"]');
                    const index = event.key === 'ArrowUp' ? (options?.length || 1) - 1 : 0;
                    options?.[index]?.focus();
                  });
                }}
              ><ChevronDown className="layout-branch-switcher-chevron" size={15} aria-hidden="true" /></button>}
              {canSwitchBranches && branchSwitcherOpen && <div id="layout-branch-switcher-menu" className="layout-branch-switcher-menu" role="menu" aria-label="Select branch" ref={branchSwitcherMenuRef} onKeyDown={handleBranchMenuKeyDown}>
                {branchOptions.map(option => {
                  const selected = option.id === String(activeBranchId || '');
                  const isGlobal = option.id === '';
                  return (
                    <button
                      key={option.id || 'all-branches'}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      className={`layout-branch-switcher-option${selected ? ' is-selected' : ''}`}
                      onClick={() => {
                        switchActiveBranch(option.id);
                        setBranchSwitcherOpen(false);
                      }}
                    >
                      <span className={`layout-branch-option-icon${isGlobal ? ' is-global' : ''}`} aria-hidden="true">{isGlobal ? <Globe size={15} /> : <Building2 size={15} />}</span>
                      <span className="layout-branch-option-copy">
                        <span className="layout-branch-option-name">{option.name}</span>
                        {option.detail && <span className="layout-branch-option-detail">{option.detail}</span>}
                      </span>
                      {selected && <Check className="layout-branch-option-check" size={16} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>}
            </div>
            {!isMasterAdmin && <div className="layout-shortcut-menu" ref={shortcutsRef}>
              <button
                type="button"
                className="layout-shortcut-trigger"
                aria-label="Open quick links"
                title="Quick links"
                aria-haspopup="menu"
                aria-expanded={shortcutsOpen}
                onClick={() => {
                  setShortcutsOpen(open => !open);
                }}
              >
                <svg width="19" height="19" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="layout-shortcut-grid-icon">
                  {[2, 8, 14].flatMap(y => [2, 8, 14].map(x => <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" rx="1" />))}
                </svg>
              </button>
              {shortcutsOpen && <div className="layout-shortcut-dropdown" role="menu" aria-label="Quick links">
                <div className="layout-shortcut-heading">Quick links</div>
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
            <label className="layout-language-switcher">
              <Languages size={18} aria-hidden="true" />
              <select
                data-no-translate
                aria-label={translateUi('Select language')}
                title={translateUi('Select language')}
                value={language}
                onChange={event => setLanguage(event.target.value)}
              >
                {languageOptions.map(option => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="layout-theme-toggle"
              role="switch"
              aria-checked={theme === 'dark'}
              aria-label="Dark mode"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
            </button>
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
          <Outlet context={{ guidePaths: navItems.flatMap(item => [item.path, ...(item.children || []).map(child => child.path)]) }} />
        </main>
      </div>
      {guideOpen && <React.Suspense fallback={null}>
        <QuickGuideOverlay
          guidePaths={navItems.flatMap(item => [item.path, ...(item.children || []).map(child => child.path)])}
          onClose={() => setGuideOpen(false)}
        />
      </React.Suspense>}
    </div>
  );
}
