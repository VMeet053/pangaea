import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './lib/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Leads from './pages/Leads';
import NewLead from './pages/NewLead';
import LeadDetail from './pages/LeadDetail';
import EditLead from './pages/EditLead';
import Finance from './pages/Finance';
import Agreements from './pages/Agreements';
import CreateAccount from './pages/CreateAccount';
import ManageDirectors from './pages/ManageDirectors';
import ManageBranchAdmins from './pages/ManageBranchAdmins';
import ManageBranches from './pages/ManageBranches';
import Attendance from './pages/Attendance';
import LeadTransfer from './pages/LeadTransfer';
import Profile from './pages/Profile';
import AgentDashboard from './pages/AgentDashboard';
import ClientPortal from './pages/ClientPortal';
import Tasks from './pages/Tasks';
import Announcements from './pages/Announcements';
import HR from './pages/HR';
import Appointments from './pages/Appointments';
import Trash from './pages/Trash';
import AuditLogs from './pages/AuditLogs';
import Eoi from './pages/Eoi';
import EoiTracking from './pages/EoiTracking';
import Admissions from './pages/Admissions';
import AdmissionDetail from './pages/AdmissionDetail';
import CollegesCourses from './pages/CollegesCourses';
import SkillAssessment from './pages/SkillAssessment';
import SkillAssessmentDetail from './pages/SkillAssessmentDetail';
import ExpiryPage from './pages/ExpiryPage';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<Login />} />

          {/* All authenticated users */}
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/immigration" element={<AgentDashboard />} />
              <Route path="/client-portal" element={<ClientPortal />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/leads" element={<Leads />} />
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
              <Route path="/attendance" element={<Attendance />} />
              <Route path="/tasks" element={<Tasks />} />
              <Route path="/announcements" element={<Announcements />} />
              <Route path="/appointments" element={<Appointments />} />

              {/* CEO + Director only */}
              <Route element={<ProtectedRoute roles={['CEO', 'DIRECTOR']} />}>
                <Route path="/finance" element={<Finance />} />
                <Route path="/create-account" element={<CreateAccount />} />
                <Route path="/branch-admins" element={<ManageBranchAdmins />} />
                <Route path="/leads/transfer" element={<LeadTransfer />} />
              </Route>

              {/* CEO + Director + HR */}
              <Route element={<ProtectedRoute roles={['CEO', 'DIRECTOR', 'HR']} />}>
                <Route path="/hr" element={<HR />} />
              </Route>

              <Route element={<ProtectedRoute roles={['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN']} />}>
                <Route path="/colleges-courses" element={<CollegesCourses />} />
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
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
