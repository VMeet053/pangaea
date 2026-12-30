import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './lib/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import RouteMetadata from './components/RouteMetadata';
import Layout from './components/Layout';
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Chat = lazy(() => import('./pages/Chat'));
const Leads = lazy(() => import('./pages/Leads'));
const NewLead = lazy(() => import('./pages/NewLead'));
const LeadDetail = lazy(() => import('./pages/LeadDetail'));
const EditLead = lazy(() => import('./pages/EditLead'));
const Finance = lazy(() => import('./pages/Finance'));
const FinanceRecords = lazy(() => import('./pages/FinanceRecords'));
const EligibilityCheck = lazy(() => import('./pages/EligibilityCheck'));
const Vevo = lazy(() => import('./pages/Vevo'));
const UsefulLinks = lazy(() => import('./pages/UsefulLinks'));
const ImpForms = lazy(() => import('./pages/ImpForms'));
const Form1002 = lazy(() => import('./pages/Form1002'));
const Form1006 = lazy(() => import('./pages/Form1006'));
const AdditionalImmigrationForm = lazy(() => import('./pages/AdditionalImmigrationForm'));
const FormReplies = lazy(() => import('./pages/FormReplies'));
const FormReplyDetail = lazy(() => import('./pages/FormReplyDetail'));
const ClientLeads = lazy(() => import('./pages/ClientLeads'));
const QuickClientLead = lazy(() => import('./pages/QuickClientLead'));
const QuickLeadsList = lazy(() => import('./pages/QuickLeadsList'));
const ClientLeadReview = lazy(() => import('./pages/ClientLeadReview'));
const SharedClientLead = lazy(() => import('./pages/SharedClientLead'));
const SharedClientForm = lazy(() => import('./pages/SharedClientForm'));
const SharedManualAgreement = lazy(() => import('./pages/SharedManualAgreement'));
const Agreements = lazy(() => import('./pages/Agreements'));
const CreateAccount = lazy(() => import('./pages/CreateAccount'));
const ManageDirectors = lazy(() => import('./pages/ManageDirectors'));
const ManageBranchAdmins = lazy(() => import('./pages/ManageBranchAdmins'));
const ManageBranches = lazy(() => import('./pages/ManageBranches'));
const Attendance = lazy(() => import('./pages/Attendance'));
const LeadTransfer = lazy(() => import('./pages/LeadTransfer'));
const Profile = lazy(() => import('./pages/Profile'));
const AgentDashboard = lazy(() => import('./pages/AgentDashboard'));
const ClientPortal = lazy(() => import('./pages/ClientPortal'));
const Tasks = lazy(() => import('./pages/Tasks'));
const Announcements = lazy(() => import('./pages/Announcements'));
const Executive = lazy(() => import('./pages/Executive'));
const ExecutiveLeaders = lazy(() => import('./pages/ExecutiveLeaders'));
const HR = lazy(() => import('./pages/HR'));
const Appointments = lazy(() => import('./pages/Appointments'));
const Trash = lazy(() => import('./pages/Trash'));
const AuditLogs = lazy(() => import('./pages/AuditLogs'));
const QuickGuide = lazy(() => import('./pages/QuickGuide'));
const Eoi = lazy(() => import('./pages/Eoi'));
const EoiTracking = lazy(() => import('./pages/EoiTracking'));
const Admissions = lazy(() => import('./pages/Admissions'));
const AdmissionDetail = lazy(() => import('./pages/AdmissionDetail'));
const CollegesCourses = lazy(() => import('./pages/CollegesCourses'));
const SkillAssessment = lazy(() => import('./pages/SkillAssessment'));
const SkillAssessmentDetail = lazy(() => import('./pages/SkillAssessmentDetail'));
const ExpiryPage = lazy(() => import('./pages/ExpiryPage'));
const MasterAdmin = lazy(() => import('./pages/MasterAdmin'));
const MasterAdminSetup = lazy(() => import('./pages/MasterAdminSetup'));

function PageLoading() {
  return <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500" role="status">Loading page…</div>;
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <RouteMetadata />
        <Suspense fallback={<PageLoading />}>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<Login />} />
          <Route path="/shared/forms" element={<SharedClientForm />} />
          <Route path="/shared/client-lead" element={<SharedClientLead />} />
          <Route path="/shared/manual-agreement" element={<SharedManualAgreement />} />

          {/* All authenticated users */}
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/chat" element={<Chat />} />
              <Route path="/immigration" element={<AgentDashboard />} />
              <Route path="/client-portal" element={<ClientPortal />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/leads" element={<Leads />} />
              <Route path="/tra" element={<Leads />} />
              <Route path="/tra/:id" element={<LeadDetail />} />
              <Route path="/client-leads" element={<ClientLeads />} />
              <Route path="/client-leads/quick" element={<QuickClientLead />} />
              <Route path="/client-leads/quick/list" element={<QuickLeadsList />} />
              <Route path="/client-leads/quick/list/:id" element={<LeadDetail />} />
              <Route path="/client-leads/:submissionId" element={<ClientLeadReview />} />
              <Route path="/passport-expiry" element={<ExpiryPage kind="passport" />} />
              <Route path="/visa-expiry" element={<ExpiryPage kind="visa" />} />
              <Route path="/skill-assessment" element={<SkillAssessment />} />
              <Route path="/skill-assessment/:id" element={<SkillAssessmentDetail />} />
              <Route path="/admissions" element={<Admissions />} />
              <Route path="/admissions/:leadId" element={<AdmissionDetail />} />
              <Route path="/eoi" element={<EoiTracking />} />
              <Route path="/eoi/pdf-uploads" element={<Eoi />} />
              <Route path="/eoi/admissions" element={<Navigate to="/admissions" replace />} />
              <Route path="/eoi/:section" element={<EoiTracking />} />
              <Route path="/leads/new" element={<NewLead />} />
              <Route path="/leads/:id" element={<LeadDetail />} />
              <Route path="/leads/:id/edit" element={<EditLead />} />
              <Route path="/agreements" element={<Agreements />} />
              <Route path="/vevo" element={<Vevo />} />
              <Route path="/useful-links" element={<UsefulLinks />} />
              <Route path="/imp-forms" element={<ImpForms />} />
              <Route path="/imp-forms/replies" element={<FormReplies />} />
              <Route path="/imp-forms/replies/:submissionId" element={<FormReplyDetail />} />
              <Route path="/imp-forms/1002" element={<Form1002 />} />
              <Route path="/imp-forms/1006" element={<Form1006 />} />
              <Route path="/imp-forms/:formType" element={<AdditionalImmigrationForm />} />
              <Route path="/attendance" element={<Attendance />} />
              <Route path="/tasks" element={<Tasks />} />
              <Route path="/announcements" element={<Announcements />} />
              <Route path="/executive" element={<Executive />} />
              <Route path="/executive/leadership" element={<ExecutiveLeaders />} />
              <Route path="/appointments" element={<Appointments />} />
              <Route path="/quick-guide" element={<QuickGuide />} />
              <Route path="/finance/payment-scheduler" element={<FinanceRecords kind="schedule" />} />
              <Route path="/finance/refunds" element={<FinanceRecords kind="refund" />} />
              <Route path="/eligibility-check" element={<EligibilityCheck />} />
              <Route path="/eligibility-check/ai" element={<EligibilityCheck section="ai" />} />
              <Route path="/eligibility-check/course-finder" element={<EligibilityCheck section="courses" />} />

              {/* CEO + Director only */}
              <Route element={<ProtectedRoute roles={['CEO', 'DIRECTOR']} />}>
                <Route path="/finance" element={<Finance />} />
                <Route path="/create-account" element={<CreateAccount />} />
                <Route path="/branch-admins" element={<ManageBranchAdmins />} />
                <Route path="/leads/transfer" element={<LeadTransfer />} />
              </Route>

              {/* CEO-only one-time setup, hidden from the sidebar and disabled after first setup */}
              <Route element={<ProtectedRoute ceoOnly />}>
                <Route path="/setup-admin-login" element={<MasterAdminSetup />} />
              </Route>

              {/* CEO + Director + HR */}
              <Route element={<ProtectedRoute roles={['CEO', 'DIRECTOR', 'HR']} />}>
                <Route path="/hr" element={<HR />} />
              </Route>

              <Route element={<ProtectedRoute roles={['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN']} />}>
                <Route path="/colleges-courses" element={<CollegesCourses />} />
              </Route>

              {/* Separate Master Admin login only */}
              <Route element={<ProtectedRoute masterAdminOnly />}>
                <Route path="/access-control" element={<MasterAdmin />} />
              </Route>

              {/* CEO only */}
              <Route element={<ProtectedRoute roles={['CEO']} />}>
                <Route path="/directors" element={<ManageDirectors />} />
                <Route path="/trash" element={<Trash />} />
                <Route path="/activity-logs" element={<AuditLogs />} />
              </Route>

              {/* CEO + Director — manage branches */}
              <Route element={<ProtectedRoute roles={['CEO', 'DIRECTOR']} />}>
                <Route path="/branches" element={<ManageBranches />} />
              </Route>

              <Route path="/" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
