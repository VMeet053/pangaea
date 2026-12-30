import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { translateUi, useLanguage } from '../lib/uiLanguage.js';

const ROUTE_METADATA = [
  [/^\/login\/?$/, 'Sign in', 'Secure sign in to the Pangaea Pathways CRM.'],
  [/^\/setup-admin-login\/?$/, 'Set up administrator login', 'Create the separate Master Admin login for Pangaea Pathways CRM.'],
  [/^\/access-control\/?$/, 'Roles and users', 'Manage CRM roles, permissions and user accounts.'],
  [/^\/dashboard\/?$/, 'Dashboard', 'View CRM activity, assigned tasks and client pipeline summaries.'],
  [/^\/chat\/?$/, 'Chat', 'Chat privately with CRM staff and share files.'],
  [/^\/leads\/new\/?$/, 'Create lead', 'Add a client lead to the Pangaea Pathways CRM.'],
  [/^\/client-leads\/?$/, 'Client Leads', 'Create private client intake links and review submitted lead details.'],
  [/^\/client-leads\/quick\/?$/, 'Quick Lead', 'Create a lead with client information.'],
  [/^\/client-leads\/quick\/list\/?$/, 'Quick Leads List', 'Review client leads created with Quick Lead.'],
  [/^\/client-leads\/quick\/list\/[^/]+\/?$/, 'Quick Lead details', 'Review client information, file notes and follow-ups.'],
  [/^\/client-leads\/[^/]+\/?$/, 'Review client lead', 'Verify a submitted client lead before adding it to Leads.'],
  [/^\/leads\/[^/]+\/edit\/?$/, 'Edit lead', 'Review and update a client lead in the CRM.'],
  [/^\/leads\/[^/]+\/?$/, 'Lead details', 'Review client details, services, documents and follow-up activity.'],
  [/^\/leads\/?$/, 'Leads', 'Search and manage client leads in the CRM.'],
  [/^\/tra(?:\/.*)?$/, 'TRA', 'Manage TRA assessments, documents and progress.'],
  [/^\/admissions(?:\/.*)?$/, 'Admissions', 'Track student admission cases, documents and progress.'],
  [/^\/skill-assessment(?:\/.*)?$/, 'Skills assessment', 'Manage skills assessment applications and supporting records.'],
  [/^\/eoi(?:\/.*)?$/, 'EOI management', 'Manage EOI records, points, evidence, alerts and tasks.'],
  [/^\/immigration\/?$/, 'Immigration pipeline', 'Review immigration cases and their current stages.'],
  [/^\/appointments\/?$/, 'Appointments', 'Manage client and team appointments.'],
  [/^\/client-portal\/?$/, 'Client portal', 'Manage client portal access and documents.'],
  [/^\/passport-expiry\/?$/, 'Passport expiry', 'Review passport expiry records and reminders.'],
  [/^\/visa-expiry\/?$/, 'Visa expiry', 'Review visa expiry records and reminders.'],
  [/^\/finance\/?$/, 'Finance', 'Review CRM finance records and payment activity.'],
  [/^\/finance\/payment-scheduler\/?$/, 'Payment Scheduler', 'Manage invoice payment schedules.'],
  [/^\/finance\/refunds\/?$/, 'Refunds', 'Record and review invoice refunds.'],
  [/^\/eligibility-check\/?$/, 'Eligibility Check', 'Explore eligibility screening and course search.'],
  [/^\/eligibility-check\/ai\/?$/, 'AI Eligibility', 'Review a preliminary course eligibility checklist.'],
  [/^\/eligibility-check\/course-finder\/?$/, 'Course Finder', 'Search saved college course offerings.'],
  [/^\/vevo\/?$/, 'Vevo', 'Dedicated Vevo workspace in the Pangaea Pathways CRM.'],
  [/^\/useful-links\/?$/, 'Useful links', 'Quick access to Australian and Indian government and visa resources.'],
  [/^\/imp-forms\/?$/, 'IMP FORMS', 'Browse important immigration forms.'],
  [/^\/imp-forms\/replies\/?$/, 'Form Replies', 'Review saved client immigration form responses.'],
  [/^\/imp-forms\/replies\/[^/]+\/?$/, 'Saved immigration form', 'Review a saved client immigration form response.'],
  [/^\/imp-forms\/1002\/?$/, 'Form 1002', 'Complete the application by a subclass 445 dependent child for a permanent partner visa.'],
  [/^\/imp-forms\/1006\/?$/, 'Form 1006', 'Complete the Application for a Bridging visa B working copy.'],
  [/^\/imp-forms\/1023\/?$/, 'Form 1023', 'Notify the Department of incorrect information supplied previously.'],
  [/^\/imp-forms\/956a\/?$/, 'Form 956A', 'Appoint or withdraw an authorised recipient for Home Affairs correspondence.'],
  [/^\/imp-forms\/888\/?$/, 'Form 888', 'Complete a supporting statement for a Partner or Prospective Marriage visa application.'],
  [/^\/imp-forms\/40\/?$/, 'Form 40', 'Complete a sponsorship for migration working copy.'],
  [/^\/imp-forms\/80\/?$/, 'Form 80', 'Complete personal particulars for assessment including character assessment.'],
  [/^\/imp-forms\/1229\/?$/, 'Form 1229', 'Record parental consent for a child visa application.'],
  [/^\/shared\/forms\/?$/, 'Secure client form', 'Complete a form securely shared by Pangaea Pathways.'],
  [/^\/shared\/client-lead\/?$/, 'Client information form', 'Securely submit client information and documents to Pangaea Pathways.'],
  [/^\/agreements\/?$/, 'Agreements', 'Manage client agreements and related documents.'],
  [/^\/attendance\/?$/, 'Attendance', 'Review staff attendance and leave records.'],
  [/^\/tasks\/?$/, 'Tasks', 'Review assigned CRM tasks and follow-up work.'],
  [/^\/announcements\/?$/, 'Announcements', 'Review and manage internal CRM announcements.'],
  [/^\/executive\/?$/, 'Company Tree', 'View the company reporting tree.'],
  [/^\/executive\/leadership\/?$/, 'Executive', 'View company leaders above the director level.'],
  [/^\/hr\/?$/, 'HR management', 'Manage staff and human-resources records.'],
  [/^\/colleges-courses\/?$/, 'Colleges and courses', 'Search and manage colleges and course information.'],
  [/^\/branches\/?$/, 'Branches', 'Manage CRM branch locations and details.'],
  [/^\/directors\/?$/, 'Directors', 'Manage director accounts and access.'],
  [/^\/branch-admins\/?$/, 'Branch admins', 'Manage branch administrator accounts.'],
  [/^\/create-account\/?$/, 'Create account', 'Create a CRM account and assign its scope.'],
  [/^\/trash\/?$/, 'Trash', 'Review deleted CRM records.'],
  [/^\/activity-logs\/?$/, 'Activity logs', 'Review CRM account and page activity.'],
  [/^\/quick-guide\/?$/, 'Quick Guide', 'Read step-by-step instructions for using the CRM.'],
  [/^\/profile\/?$/, 'My profile', 'View and update your CRM profile and security settings.'],
];

function setMetaContent(name, content) {
  let element = document.head.querySelector(`meta[name="${name}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.name = name;
    document.head.appendChild(element);
  }
  element.content = content;
}

export default function RouteMetadata() {
  const { pathname } = useLocation();
  const language = useLanguage();

  useEffect(() => {
    const normalizedPath = pathname.replace(/\/+$/, '') || '/';
    const [, pageTitle, description] = ROUTE_METADATA.find(([pattern]) => pattern.test(normalizedPath))
      || [null, 'Pangaea Pathways CRM', 'Secure client and case management workspace for Pangaea Pathways.'];

    document.title = `${translateUi(pageTitle)} | Pangaea Pathways CRM`;
    setMetaContent('description', description);
    // CRM routes contain private client and account data and must not be indexed.
    setMetaContent('robots', 'noindex, nofollow, noarchive');
    setMetaContent('googlebot', 'noindex, nofollow, noarchive');
  }, [pathname, language]);

  return null;
}
