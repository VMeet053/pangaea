import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Clock, FileText, List, LoaderCircle, User, UserPlus } from 'lucide-react';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';

const inputClass = 'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-100';
const initial = {
  firstName: '', lastName: '', email: '', phone: '', contactCode: '+91',
  dateOfBirth: '', gender: '', maritalStatus: '', passportNumber: '',
  countryOfPassport: '', passportIssueDate: '', passportExpiryDate: '',
  addressLine1: '', addressLine2: '', city: '', state: '', zipcode: '', country: '',
};

export default function QuickClientLead() {
  const { user, accessibleBranches = [], activeBranchId, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(initial);
  const [branchId, setBranchId] = useState(() => {
    const preferred = String(activeBranchId || user?.branchId || '');
    return accessibleBranches.some(branch => String(branch._id) === preferred)
      ? preferred : accessibleBranches.length === 1 ? String(accessibleBranches[0]._id) : '';
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('client-info');

  const update = event => setForm(previous => ({ ...previous, [event.target.name]: event.target.value }));
  const field = (name, label, type = 'text', required = false) => <label className="block text-sm font-medium text-slate-700">
    {label}{required && ' *'}
    <input className={inputClass} name={name} type={type} value={form[name]} onChange={update} required={required} />
  </label>;
  const select = (name, label, options) => <label className="block text-sm font-medium text-slate-700">
    {label}
    <select className={inputClass} name={name} value={form[name]} onChange={update}>
      <option value="">Select {label.toLowerCase()}</option>
      {options.map(option => <option key={option} value={option}>{option}</option>)}
    </select>
  </label>;

  const submit = async event => {
    event.preventDefault();
    if (saving) return;
    const destination = event.nativeEvent.submitter?.value || 'client-info';
    const showError = message => { setError(message); setTab('client-info'); };
    const values = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]));
    if (!values.firstName || !values.lastName) { showError('Enter the client’s first and last name.'); return; }
    if (!values.email && !values.phone) { showError('Enter a phone number or email address.'); return; }
    if (values.email && !event.currentTarget.elements.email.validity.valid) { showError('Enter a valid email address.'); return; }
    if (values.phone && !values.contactCode) { showError('Enter the phone country code.'); return; }
    if (!branchId) { showError('Select a CRM branch.'); return; }
    const address = Object.fromEntries(['addressLine1', 'addressLine2', 'city', 'state', 'zipcode', 'country'].map(key => [key, values[key]]));
    const hasAddress = Object.values(address).some(Boolean);
    const { firstName, lastName, email, phone, contactCode } = values;
    const payload = {
      firstName, lastName, fullName: `${firstName} ${lastName}`, email,
      phone: phone ? `${contactCode} ${phone}` : '',
      ...Object.fromEntries(['dateOfBirth', 'gender', 'maritalStatus', 'passportNumber', 'countryOfPassport', 'passportIssueDate', 'passportExpiryDate'].filter(key => values[key]).map(key => [key, values[key]])),
      ...(phone ? { phoneNumbers: [{ contactType: 'Personal', contactCode, contactNumber: phone, isPreferred: true }] } : {}),
      ...(email ? { emailAddresses: [{ emailType: 'Personal', emailAddress: email, isPreferred: true }] } : {}),
      ...(hasAddress ? { addresses: [{ ...address, addressType: 'Permanent', isDefault: true }] } : {}),
      branchId, ...(user?._id || user?.id ? { ownerId: String(user._id || user.id) } : {}),
      leadStatus: 'NEW', isQuickLead: true,
    };
    setError('');
    setSaving(true);
    try {
      const { data } = await axios.post('/api/leads', payload);
      navigate(`/client-leads/quick/list/${data.id}?tab=${encodeURIComponent(destination)}`);
    } catch (requestError) {
      const detail = requestError.response?.data?.detail;
      showError(typeof detail === 'string' ? detail : 'The lead could not be saved. Please check the details and try again.');
    } finally { setSaving(false); }
  };

  return <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
    <Link to="/client-leads" className="inline-flex items-center gap-2 text-sm font-medium text-sky-700 hover:text-sky-900"><ArrowLeft size={16} /> Client Leads</Link>
    <header className="flex flex-wrap items-center gap-3">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800"><UserPlus size={24} /></span>
      <div><h1 className="text-2xl font-bold text-slate-900">Quick Lead</h1><p className="mt-1 text-sm text-slate-500">Enter client details to create a lead.</p></div>
      {hasPermission('leads', 'list') && <Link to="/client-leads/quick/list" className="ml-auto inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-white px-4 py-2.5 text-sm font-semibold text-sky-700 hover:bg-sky-50"><List size={17} /> Quick Leads List</Link>}
    </header>
    <nav aria-label="Quick Lead sections" className="flex flex-wrap gap-1 border-b border-slate-200">
      {[['client-info', 'Client Info', User], ['file-notes', 'File Notes', FileText], ['follow-up', 'Follow-up', Clock]].map(([key, label, Icon]) =>
        <button key={key} type="button" onClick={() => setTab(key)} aria-current={tab === key ? 'page' : undefined}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold ${tab === key ? 'border-sky-700 text-sky-700' : 'border-transparent text-slate-600 hover:text-sky-700'}`}>
          <Icon size={17} /> {label}
        </button>)}
    </nav>
    {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    <form id="quick-lead-form" noValidate hidden={tab !== 'client-info'} onSubmit={submit} className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">Personal information</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {field('firstName', 'First name', 'text', true)}{field('lastName', 'Last name', 'text', true)}
          {field('dateOfBirth', 'Date of birth', 'date')}
          {select('gender', 'Gender', ['Male', 'Female', 'Other'])}
          {select('maritalStatus', 'Marital status', ['Never Married', 'Married', 'Divorced', 'Widowed', 'Separated', 'De Facto'])}
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">Contact information</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">Enter at least one phone number or email address.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {field('contactCode', 'Phone country code')}{field('phone', 'Phone number', 'tel')}{field('email', 'Email address', 'email')}
        </div>
      </section>
      <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <summary className="cursor-pointer text-lg font-semibold text-slate-900">Passport information <span className="text-sm font-normal text-slate-500">(optional)</span></summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {field('passportNumber', 'Passport number')}{field('countryOfPassport', 'Country of passport')}
          {field('passportIssueDate', 'Issue date', 'date')}{field('passportExpiryDate', 'Expiry date', 'date')}
        </div>
      </details>
      <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <summary className="cursor-pointer text-lg font-semibold text-slate-900">Address <span className="text-sm font-normal text-slate-500">(optional)</span></summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {field('addressLine1', 'Address line 1')}{field('addressLine2', 'Address line 2')}{field('city', 'City')}
          {field('state', 'State')}{field('zipcode', 'Postal code')}{field('country', 'Country')}
        </div>
      </details>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <label className="block max-w-sm text-sm font-medium text-slate-700">CRM branch *
          <select className={inputClass} value={branchId} onChange={event => setBranchId(event.target.value)} required>
            <option value="">Select branch</option>
            {accessibleBranches.map(branch => <option key={branch._id} value={String(branch._id)}>{branch.name}{branch.city ? ` · ${branch.city}` : ''}</option>)}
          </select>
        </label>
        <div className="mt-5 flex justify-end gap-3">
          <Link to="/client-leads" className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</Link>
          <button type="submit" value="client-info" disabled={saving || !accessibleBranches.length} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">
            {saving && <LoaderCircle size={16} className="animate-spin" />}{saving ? 'Saving' : 'Create Quick Lead'}
          </button>
        </div>
      </section>
    </form>
    {tab !== 'client-info' && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold text-slate-900">{tab === 'file-notes' ? 'File Notes' : 'Follow-up'}</h2>
      <p className="mt-2 text-sm text-slate-600">Save the client information first to add {tab === 'file-notes' ? 'file notes' : 'a follow-up'} to this lead.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={() => setTab('client-info')} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Back to Client Info</button>
        <button type="submit" form="quick-lead-form" value={tab} disabled={saving || !accessibleBranches.length || !hasPermission('leads', 'list')} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">
          {saving && <LoaderCircle size={16} className="animate-spin" />} Save and open {tab === 'file-notes' ? 'File Notes' : 'Follow-up'}
        </button>
      </div>
    </section>}
  </main>;
}
