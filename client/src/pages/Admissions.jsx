import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { GraduationCap, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { campusOptionsForCourse, normalizedAdmissionCampus } from '../lib/collegeCampus';
import { useAuth } from '../lib/AuthContext';

const EMPTY_FILTERS = { query: '', college: '', from: '', to: '' };
const ADMISSION_QUALIFICATIONS = ['Doctoral Degree (PhD)', "Master's Degree (Research)", "Master's Degree", "Bachelor's Degree", 'Diploma Degree', 'Trade Course', 'Certificate IV', 'Certificate III', 'ELICOS Course', 'Professional Year'];
const ADMISSION_SERVICE_TYPES = ['Student Visa', 'Visitor Visa', 'PR Visa', 'Work Permit', 'Skills assessment', 'English Exams', 'Admission', 'Other'];
const CURRENT_VISA_TYPES = ['Student Visa', 'Visitor Visa', 'Bridging Visa', 'Work Visa', 'Other'];
const ADMISSION_STATUSES = [
  { value: 'Active', label: 'Active Admissions' },
  { value: 'Offer Received', label: 'Offer Received' },
  { value: 'Closed', label: 'Closed Admissions' },
];

function firstValue(sources, keys) {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const key of keys) {
      const value = source[key];
      if (value !== undefined && value !== null && String(value).trim() !== '') return value;
    }
  }
  return '';
}

function readableError(error, fallback) {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map(item => {
    const field = item?.loc?.at?.(-1);
    return `${field ? `${field}: ` : ''}${item?.msg || JSON.stringify(item)}`;
  }).join(', ');
  if (detail && typeof detail === 'object') return detail.message || detail.msg || JSON.stringify(detail);
  return fallback;
}

function admissionRows(leads, collegeCatalog = []) {
  const rows = leads.flatMap(lead => {
    const services = Array.isArray(lead.services) ? lead.services : [];
    let admissionServices = services.map((service, serviceIndex) => ({ service, serviceIndex }))
      .filter(({ service }) => String(service?.serviceType || '').trim().toLowerCase() === 'admission' || service?.admissionCourse);
    if (!admissionServices.length && !lead.admissionDeletedAt && (String(lead.serviceType || '').trim().toLowerCase() === 'admission' || lead.admissionCourse || lead.admissionDetails)) {
      admissionServices = [{ service: lead.admissionDetails || lead, serviceIndex: -1 }];
    }

    return admissionServices.map(({ service, serviceIndex }, index) => {
      const details = lead.admissionDetails || lead.educationDetails || lead.studyDetails || {};
      const sources = [service, details, lead];
      const phone = lead.phone || lead.phoneNumbers?.find(item => item.isPreferred)?.contactNumber || lead.phoneNumbers?.[0]?.contactNumber || '';
      const email = lead.email || lead.emailAddresses?.find(item => item.isPreferred)?.emailAddress || lead.emailAddresses?.[0]?.emailAddress || '';
      const status = String(firstValue(sources, ['admissionStatus', 'studentStatus', 'offerStatus']) || '').trim();
      const intakeDate = firstValue(sources, ['intakeDate', 'intake', 'courseStartDate', 'startDate']);
      const durationMonths = firstValue(sources, ['courseDurationMonths', 'durationMonths', 'courseDuration', 'duration']);
      const collegeName = firstValue(sources, ['collegeName', 'college', 'institutionName', 'institution', 'providerName']);
      const courseName = firstValue(sources, ['courseName', 'admissionCourse', 'course', 'courseTitle', 'programName', 'productLine']);
      const currentCampus = firstValue(sources, ['campus', 'campusName', 'studyCampus', 'location']);
      const studentId = firstValue([lead], ['studentId', 'studentCode', 'leadCode'])
        || (lead.leadNo ? `LEAD-${String(lead.leadNo).padStart(4, '0')}` : `STU-${String(lead._id || '').slice(-6).toUpperCase()}`);
      return {
        key: `${lead._id}-${service._id || service.admissionCourse || index}`,
        studentId,
        sortDate: firstValue([service, lead], ['admissionCreatedAt', 'createdAt']),
        leadId: lead._id,
        serviceIndex,
        name: lead.fullName || [lead.firstName, lead.lastName].filter(Boolean).join(' ') || 'Unnamed student',
        phone,
        email,
        college: collegeName,
        course: courseName,
        qualification: firstValue(sources, ['qualification']),
        intakeDate,
        campus: normalizedAdmissionCampus(collegeCatalog, collegeName, courseName, currentCampus),
        status,
        durationMonths,
        admissionServiceType: firstValue(sources, ['admissionServiceType', 'visaServiceType', 'currentVisaType']),
        admissionServiceOther: firstValue(sources, ['admissionServiceOther']),
        dateOfBirth: firstValue([lead, details, service], ['dateOfBirth', 'dob']),
        currentVisaType: firstValue([lead, service, details], ['currentVisaType', 'visaType']),
        currentVisaDetails: firstValue([lead, service, details], ['currentVisaDetails', 'otherCurrentVisaType', 'visaTypeOther']),
        visaExpiryDate: firstValue([lead, service, details], ['visaExpiryDate', 'currentVisaExpiryDate']),
        tuitionFees: firstValue(sources, ['tuitionFees', 'tuitionFee']),
        materialFees: firstValue(sources, ['materialFees', 'materialsFee']),
        scholarship: firstValue(sources, ['scholarship', 'scholarshipAmount']),
        discount: firstValue(sources, ['discount', 'discountAmount']),
        flyVisaNetFees: firstValue(sources, ['flyVisaNetFees', 'flyVisaFees']),
        collegeNetFees: firstValue(sources, ['collegeNetFees', 'netCollegeFees']),
      };
    });
  });
  rows.sort((a, b) => String(b.sortDate || '').localeCompare(String(a.sortDate || '')) || a.key.localeCompare(b.key));
  return rows;
}

function dateValue(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function durationInMonths(value) {
  if (value === '' || value === null || value === undefined) return 0;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  const match = String(value).toLowerCase().match(/(\d+(?:\.\d+)?)\s*(year|yr|month|mo|week|day)/);
  if (!match) return 0;
  const amount = Number(match[1]);
  if (match[2].startsWith('year') || match[2] === 'yr') return amount * 12;
  if (match[2].startsWith('week')) return amount / 4.345;
  if (match[2].startsWith('day')) return amount / 30.44;
  return amount;
}

function isClosedStudent(row) {
  const intake = dateValue(row.intakeDate);
  const months = durationInMonths(row.durationMonths);
  if (!intake || !months) return false;
  const endDate = new Date(intake);
  endDate.setMonth(endDate.getMonth() + months);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return endDate < today;
}

function statusFor(row) {
  if (isClosedStudent(row)) return 'closed';
  const value = row.status.trim().toLowerCase();
  if (value.includes('offer')) return 'offer';
  if (value.includes('active') || value === 'enrolled' || value.includes('studying')) return 'active';
  if (value.includes('closed') || value.includes('close')) return 'closed';
  return 'other';
}

function formatIntake(value) {
  const date = dateValue(value);
  return date ? date.toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
}

function inputClass() {
  return 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100';
}

function dateInputValue(value) {
  if (!value) return '';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function admissionEditValues(row, collegeCatalog) {
  const collegeName = row.college || '';
  const selectedCollege = collegeCatalog.find(college => college.collegeName.toLocaleLowerCase() === collegeName.toLocaleLowerCase());
  const availableCourses = (selectedCollege?.courses || []).map(course => String(course?.courseName || '').trim()).filter(Boolean);
  const savedCourse = String(row.course || '').trim();
  const courseIsInCatalog = availableCourses.some(course => course.toLocaleLowerCase() === savedCourse.toLocaleLowerCase());
  const campusOptions = campusOptionsForCourse(selectedCollege, courseIsInCatalog ? savedCourse : '');
  const savedCampus = normalizedAdmissionCampus(collegeCatalog, collegeName, courseIsInCatalog ? savedCourse : '', row.campus);
  return {
    fullName: row.name === 'Unnamed student' ? '' : row.name,
    phone: row.phone || '',
    email: row.email || '',
    admissionStatus: row.status || 'Active',
    admissionServiceType: row.admissionServiceType || '',
    admissionServiceOther: row.admissionServiceOther || '',
    dateOfBirth: dateInputValue(row.dateOfBirth),
    currentVisaType: CURRENT_VISA_TYPES.includes(row.currentVisaType || '') ? row.currentVisaType : row.currentVisaType ? 'Other' : '',
    currentVisaDetails: row.currentVisaDetails || (row.currentVisaType && !CURRENT_VISA_TYPES.includes(row.currentVisaType) ? row.currentVisaType : ''),
    visaExpiryDate: dateInputValue(row.visaExpiryDate),
    qualification: row.qualification || (courseIsInCatalog ? '' : savedCourse),
    collegeName,
    courseName: courseIsInCatalog ? savedCourse : '',
    intakeDate: dateInputValue(row.intakeDate),
    campus: campusOptions.find(campus => campus.toLocaleLowerCase() === savedCampus.toLocaleLowerCase()) || (campusOptions.length === 1 ? campusOptions[0] : ''),
    tuitionFees: String(row.tuitionFees ?? '0'),
    materialFees: String(row.materialFees ?? '0'),
    courseDurationMonths: row.durationMonths === '' || row.durationMonths === null ? '' : String(row.durationMonths ?? ''),
    scholarship: String(row.scholarship ?? '0'),
    discount: String(row.discount ?? '0'),
    flyVisaNetFees: String(row.flyVisaNetFees ?? '0'),
    collegeNetFees: String(row.collegeNetFees ?? '0'),
  };
}

function AdmissionEditModal({ row, saving, collegeCatalog, onClose, onSave }) {
  const [values, setValues] = useState(() => admissionEditValues(row, collegeCatalog));
  const set = (key, value) => setValues(current => ({ ...current, [key]: value }));
  const selectedCollege = collegeCatalog.find(college => college.collegeName.toLocaleLowerCase() === String(values.collegeName || '').toLocaleLowerCase());
  const courseOptions = [...new Set((selectedCollege?.courses || []).map(course => String(course?.courseName || '').trim()).filter(Boolean))];
  const campusOptions = campusOptionsForCourse(selectedCollege, values.courseName);
  const field = (label, key, type = 'text', options = null, selectProps = {}) => <label className="block space-y-1.5 text-xs font-medium text-slate-600" key={key}>
    <span>{label}</span>
    {options ? <select required={selectProps.required} disabled={selectProps.disabled} value={values[key]} onChange={event => {
      const value = event.target.value;
      if (key === 'collegeName') setValues(current => ({ ...current, collegeName: value, courseName: '', campus: '' }));
      else if (key === 'courseName') {
        const availableCampuses = campusOptionsForCourse(selectedCollege, value);
        setValues(current => ({ ...current, courseName: value, campus: availableCampuses.length === 1 ? availableCampuses[0] : '' }));
      } else if (key === 'currentVisaType') setValues(current => ({ ...current, currentVisaType: value, currentVisaDetails: value === 'Other' ? current.currentVisaDetails : '' }));
      else if (key === 'admissionServiceType') setValues(current => ({ ...current, admissionServiceType: value, admissionServiceOther: value === 'Other' ? current.admissionServiceOther : '' }));
      else set(key, value);
    }} className={`${inputClass()} disabled:bg-slate-50 disabled:text-slate-400`}>
      <option value="">{selectProps.placeholder || `Select ${label.toLowerCase()}`}</option>
      {options.map(option => typeof option === 'string'
        ? <option key={option} value={option}>{option}</option>
        : <option key={option.value} value={option.value}>{option.label}</option>)}
      {values[key] && !options.some(option => (typeof option === 'string' ? option : option.value) === values[key]) && <option value={values[key]}>{values[key]}</option>}
    </select> : <input type={type} value={values[key]} onChange={event => set(key, event.target.value)} className={inputClass()} />}
  </label>;

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-3" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="edit-admission-title" className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
      <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div><h2 id="edit-admission-title" className="text-lg font-bold text-slate-900">Edit Admission</h2><p className="mt-0.5 text-xs text-slate-500">Existing student details are loaded below.</p></div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
      </header>
      <form onSubmit={event => { event.preventDefault(); onSave(values); }} className="flex min-h-0 flex-1 flex-col">
        <div className="grid gap-x-4 gap-y-4 overflow-y-auto p-5 sm:grid-cols-2">
          <label className="block space-y-1.5 text-xs font-medium text-slate-600"><span>Student ID</span><input value={row.studentId} readOnly className={`${inputClass()} bg-slate-50 text-slate-500`} /></label>
          {field('Student Name', 'fullName')}
          {field('Mobile No', 'phone', 'tel')}
          {field('Email ID', 'email', 'email')}
          {field('Admission Status', 'admissionStatus', 'text', ADMISSION_STATUSES)}
          {field('Service Type', 'admissionServiceType', 'text', ADMISSION_SERVICE_TYPES)}
          {values.admissionServiceType === 'Other' && <label className="block space-y-1.5 text-xs font-medium text-slate-600"><span>Specify service type *</span><input required maxLength="120" value={values.admissionServiceOther} onChange={event => set('admissionServiceOther', event.target.value)} className={inputClass()} placeholder="Enter the service type" /></label>}
          {field('DOB', 'dateOfBirth', 'date')}
          {field('Current Visa', 'currentVisaType', 'text', CURRENT_VISA_TYPES)}
          {values.currentVisaType === 'Other' && <label className="block space-y-1.5 text-xs font-medium text-slate-600"><span>Specify current visa *</span><input required maxLength="120" value={values.currentVisaDetails} onChange={event => set('currentVisaDetails', event.target.value)} className={inputClass()} placeholder="Enter the client’s visa type" /></label>}
          {field('Visa Expiry Date', 'visaExpiryDate', 'date')}
          {field('Qualification', 'qualification', 'text', ADMISSION_QUALIFICATIONS)}
          {field('College Name', 'collegeName', 'text', collegeCatalog.map(college => ({ value: college.collegeName, label: college.collegeName })), { required: true })}
          {field('Course Name', 'courseName', 'text', courseOptions, {
            required: true,
            disabled: !values.collegeName,
            placeholder: courseOptions.length ? 'Select course' : values.collegeName ? 'No courses for this college' : 'Select a college first',
          })}
          {field('Intake', 'intakeDate', 'date')}
          {field('Campus', 'campus', 'text', campusOptions, {
            required: true,
            disabled: !values.courseName,
            placeholder: campusOptions.length ? 'Select campus' : values.courseName ? 'No campus available' : 'Select a course first',
          })}
          {field('Tuition Fees', 'tuitionFees', 'number')}
          {field('Material Fees', 'materialFees', 'number')}
          {field('Duration (months)', 'courseDurationMonths', 'number')}
          {field('Scholarship', 'scholarship', 'number')}
          {field('Discount', 'discount', 'number')}
          {field('Pangaea Pathways net fees', 'flyVisaNetFees', 'number')}
          {field('College net fees', 'collegeNetFees', 'number')}
        </div>
        <footer className="flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">{saving ? 'Saving…' : 'Save'}</button>
        </footer>
      </form>
    </section>
  </div>;
}

function AddAdmissionModal({ branches, user, activeBranchId, collegeCatalog, saving, error, onClose, onSave }) {
  const defaultBranchId = branches.some(branch => String(branch._id) === String(activeBranchId))
    ? String(activeBranchId)
    : branches.some(branch => String(branch._id) === String(user?.branchId))
      ? String(user.branchId)
      : branches.length === 1 ? String(branches[0]._id) : '';
  const [values, setValues] = useState({
    fullName: '', email: '', phone: '', branchId: defaultBranchId, dateOfBirth: '',
    admissionStatus: 'Active', admissionServiceType: 'Student Visa', admissionServiceOther: '', qualification: '',
    collegeName: '', courseName: '', campus: '', intakeDate: '', tuitionFees: '',
    materialFees: '', courseDurationMonths: '', scholarship: '', discount: '',
    flyVisaNetFees: '', collegeNetFees: '',
  });
  const selectedCollege = collegeCatalog.find(college => String(college.collegeName || '').toLocaleLowerCase() === values.collegeName.trim().toLocaleLowerCase());
  const selectedCourse = (selectedCollege?.courses || []).find(course => String(course.courseName || '').toLocaleLowerCase() === values.courseName.trim().toLocaleLowerCase());
  const courseOptions = [...new Set((selectedCollege?.courses || []).map(course => String(course.courseName || '').trim()).filter(Boolean))];
  const campusOptions = campusOptionsForCourse(selectedCollege, values.courseName);
  const set = (key, value) => setValues(current => ({ ...current, [key]: value }));
  const field = (label, key, type = 'text', props = {}) => <label className="block min-w-0 space-y-1.5 text-xs font-medium text-slate-600" key={key}>
    <span>{label}</span>
    <input type={type} required={props.required} min={props.min} step={props.step} list={props.list} value={values[key]} onChange={event => {
      const value = event.target.value;
      if (key === 'collegeName') setValues(current => ({ ...current, collegeName: value, courseName: '', campus: '' }));
      else if (key === 'courseName') {
        const course = (selectedCollege?.courses || []).find(item => String(item.courseName || '').toLocaleLowerCase() === value.trim().toLocaleLowerCase());
        const campuses = campusOptionsForCourse(selectedCollege, value);
        setValues(current => ({
          ...current,
          courseName: value,
          campus: campuses.length === 1 ? campuses[0] : '',
          tuitionFees: course?.tuitionFees ?? current.tuitionFees,
          materialFees: course?.materialFees ?? current.materialFees,
          courseDurationMonths: course?.durationMonths ?? current.courseDurationMonths,
          scholarship: course?.scholarshipFees ?? current.scholarship,
        }));
      } else set(key, value);
    }} className={inputClass()} />
  </label>;

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-3" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="add-admission-title" className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
      <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div><h2 id="add-admission-title" className="text-lg font-bold text-slate-900">Add Student</h2><p className="mt-0.5 text-xs text-slate-500">Create the student record, admission, and course details together.</p></div>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={18} /></button>
      </header>
      <form onSubmit={event => { event.preventDefault(); onSave(values); }} className="flex min-h-0 flex-1 flex-col">
        <div className="grid gap-x-4 gap-y-4 overflow-y-auto p-5 sm:grid-cols-2 lg:grid-cols-3">
          {!branches.length && <p className="sm:col-span-2 lg:col-span-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">No branch is available for your account. Ask an administrator to assign your branch access.</p>}
          <label className="block min-w-0 space-y-1.5 text-xs font-medium text-slate-600"><span>Student name *</span><input required value={values.fullName} onChange={event => set('fullName', event.target.value)} className={inputClass()} placeholder="Full name" /></label>
          {field('Email address', 'email', 'email')}
          {field('Phone number', 'phone', 'tel')}
          <label className="block min-w-0 space-y-1.5 text-xs font-medium text-slate-600"><span>Branch *</span><select required value={values.branchId} onChange={event => set('branchId', event.target.value)} className={inputClass()}><option value="">Select branch</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}{branch.city ? ` · ${branch.city}` : ''}</option>)}</select></label>
          {field('Date of birth', 'dateOfBirth', 'date')}
          <label className="block min-w-0 space-y-1.5 text-xs font-medium text-slate-600"><span>Admission status *</span><select required value={values.admissionStatus} onChange={event => set('admissionStatus', event.target.value)} className={inputClass()}>{ADMISSION_STATUSES.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>
          <label className="block min-w-0 space-y-1.5 text-xs font-medium text-slate-600"><span>College *</span><input required list="admission-colleges" value={values.collegeName} onChange={event => { const value = event.target.value; setValues(current => ({ ...current, collegeName: value, courseName: '', campus: '' })); }} className={inputClass()} placeholder="Select or type a college" /><datalist id="admission-colleges">{collegeCatalog.map(college => <option key={college._id || college.collegeName} value={college.collegeName} />)}</datalist></label>
          {field('Course *', 'courseName', 'text', { required: true, list: 'admission-courses' })}
          {field('Campus *', 'campus', 'text', { required: true, list: 'admission-campuses' })}
          <label className="block min-w-0 space-y-1.5 text-xs font-medium text-slate-600"><span>Qualification</span><select value={values.qualification} onChange={event => set('qualification', event.target.value)} className={inputClass()}><option value="">Select qualification</option>{ADMISSION_QUALIFICATIONS.map(option => <option key={option}>{option}</option>)}</select></label>
          {field('Intake date', 'intakeDate', 'date')}
          <label className="block min-w-0 space-y-1.5 text-xs font-medium text-slate-600"><span>Visa/service type</span><select value={values.admissionServiceType} onChange={event => setValues(current => ({ ...current, admissionServiceType: event.target.value, admissionServiceOther: event.target.value === 'Other' ? current.admissionServiceOther : '' }))} className={inputClass()}>{ADMISSION_SERVICE_TYPES.map(option => <option key={option}>{option}</option>)}</select></label>
          {values.admissionServiceType === 'Other' && <label className="block min-w-0 space-y-1.5 text-xs font-medium text-slate-600"><span>Specify visa/service type *</span><input required maxLength="120" value={values.admissionServiceOther} onChange={event => set('admissionServiceOther', event.target.value)} className={inputClass()} placeholder="Enter the visa/service type" /></label>}
          {field('Tuition fees', 'tuitionFees', 'number', { min: 0, step: '0.01' })}
          {field('Material fees', 'materialFees', 'number', { min: 0, step: '0.01' })}
          {field('Course duration (months)', 'courseDurationMonths', 'number', { min: 1, step: '1' })}
          {field('Scholarship', 'scholarship', 'number', { min: 0, step: '0.01' })}
          {field('Discount', 'discount', 'number', { min: 0, step: '0.01' })}
          {field('Pangaea Pathways net fees', 'flyVisaNetFees', 'number', { min: 0, step: '0.01' })}
          {field('College net fees', 'collegeNetFees', 'number', { min: 0, step: '0.01' })}
          <datalist id="admission-courses">{courseOptions.map(course => <option key={course} value={course} />)}</datalist>
          <datalist id="admission-campuses">{campusOptions.map(campus => <option key={campus} value={campus} />)}</datalist>
          {selectedCourse && <p className="sm:col-span-2 lg:col-span-3 text-xs text-slate-500">Course and campus choices are loaded from the college catalog. You can type a custom value when needed.</p>}
        </div>
        {error && <div role="alert" className="mx-5 mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>}
        <footer className="flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
          <button type="submit" disabled={saving || !branches.length} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60">{saving && <Loader2 size={15} className="animate-spin" />}{saving ? 'Saving student…' : 'Create student'}</button>
        </footer>
      </form>
    </section>
  </div>;
}

export default function Admissions() {
  const { hasPermission, user, accessibleBranches, activeBranchId } = useAuth();
  const navigate = useNavigate();
  const [leads, setLeads] = useState([]);
  const [collegeOptions, setCollegeOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [statusFilter, setStatusFilter] = useState('all');
  const [editingRow, setEditingRow] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [page, setPage] = useState(1);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [response, collegeResponse] = await Promise.all([
        axios.get('/api/leads?scope=all&view=admissions'),
        axios.get('/api/colleges').catch(() => ({ data: [] })),
      ]);
      setLeads(Array.isArray(response.data) ? response.data : response.data?.leads || []);
      setCollegeOptions((Array.isArray(collegeResponse.data) ? collegeResponse.data : [])
        .map(college => ({
          ...college,
          collegeName: String(college?.collegeName || '').trim(),
          courses: Array.isArray(college?.courses) ? college.courses : [],
        }))
        .filter(college => college.collegeName));
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load students.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadStudents(); }, [loadStudents]);

  const saveAdmission = async values => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await axios.patch(`/api/leads/${editingRow.leadId}/admission-services/${editingRow.serviceIndex}`, {
        expectedCourse: editingRow.course || '',
        ...values,
        courseDurationMonths: values.courseDurationMonths === '' ? null : Number(values.courseDurationMonths),
      });
      setEditingRow(null);
      setNotice('Admission details updated.');
      await loadStudents();
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not update admission.');
    } finally {
      setSaving(false);
    }
  };

  const createAdmission = async values => {
    if (!values.email.trim() && !values.phone.trim()) {
      setError('Enter at least an email address or phone number so the student can be contacted.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    const nameParts = values.fullName.trim().split(/\s+/);
    const selectedCollege = collegeOptions.find(college => college.collegeName.toLocaleLowerCase() === values.collegeName.trim().toLocaleLowerCase());
    const selectedCourse = (selectedCollege?.courses || []).find(course => String(course.courseName || '').toLocaleLowerCase() === values.courseName.trim().toLocaleLowerCase());
    const duration = values.courseDurationMonths === '' ? null : Number(values.courseDurationMonths);
    const service = {
      serviceType: 'Admission',
      productLine: values.courseName.trim(),
      admissionCourse: values.courseName.trim(),
      courseName: values.courseName.trim(),
      collegeName: values.collegeName.trim(),
      campus: values.campus.trim(),
      qualification: values.qualification,
      admissionStatus: values.admissionStatus,
      admissionServiceType: values.admissionServiceType,
      admissionServiceOther: values.admissionServiceOther,
      admissionCreatedAt: new Date().toISOString(),
      intakeDate: values.intakeDate || '',
      courseDurationMonths: duration,
      durationMonths: duration,
      tuitionFees: values.tuitionFees,
      materialFees: values.materialFees,
      scholarship: values.scholarship,
      discount: values.discount,
      flyVisaNetFees: values.flyVisaNetFees,
      collegeNetFees: values.collegeNetFees,
      paymentCurrency: selectedCourse?.currency || 'AUD',
      assignTo: user?._id || user?.id || '',
      leadStatus: 'NEW',
      leadQuality: '1',
      source: 'MANUAL',
    };
    try {
      const response = await axios.post('/api/leads?module=admissions', {
        fullName: values.fullName.trim(),
        firstName: nameParts[0] || '',
        lastName: nameParts.slice(1).join(' '),
        email: values.email.trim(),
        phone: values.phone.trim(),
        dateOfBirth: values.dateOfBirth || '',
        branchId: values.branchId,
        ownerId: user?._id || user?.id || undefined,
        source: 'MANUAL',
        leadStatus: 'NEW',
        productLine: values.courseName.trim(),
        serviceType: 'Admission',
        services: [service],
      });
      setShowCreateModal(false);
      await loadStudents();
      navigate(`/admissions/${response.data.id}?serviceIndex=0`);
    } catch (createError) {
      setError(readableError(createError, 'Could not create the admission student.'));
    } finally {
      setSaving(false);
    }
  };

  const deleteAdmission = async row => {
    const confirmed = window.confirm(`Delete the admission for ${row.name}${row.course ? ` (${row.course})` : ''}? The CRM lead will remain.`);
    if (!confirmed) return;
    setError('');
    setNotice('');
    try {
      await axios.delete(`/api/leads/${row.leadId}/admission-services/${row.serviceIndex}`, { params: { expected_course: row.course || '' } });
      setNotice('Admission deleted.');
      await loadStudents();
    } catch (deleteError) {
      setError(deleteError.response?.data?.detail || 'Could not delete admission.');
    }
  };

  const students = useMemo(() => admissionRows(leads, collegeOptions), [leads, collegeOptions]);
  const counts = useMemo(() => ({
    total: students.length,
    active: students.filter(row => statusFor(row) === 'active').length,
    offer: students.filter(row => statusFor(row) === 'offer').length,
    closed: students.filter(row => statusFor(row) === 'closed').length,
  }), [students]);
  const colleges = useMemo(() => [...new Set(students.map(row => row.college).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [students]);
  const filteredStudents = useMemo(() => {
    const query = filters.query.trim().toLowerCase();
    return students.filter(row => {
      const status = statusFor(row);
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (filters.college && row.college !== filters.college) return false;
      const haystack = [row.name, row.studentId, row.phone, row.email, row.college, row.course, row.campus].join(' ').toLowerCase();
      if (query && !haystack.includes(query)) return false;
      const intake = dateValue(row.intakeDate);
      if (filters.from && (!intake || intake < new Date(`${filters.from}T00:00:00`))) return false;
      if (filters.to && (!intake || intake > new Date(`${filters.to}T23:59:59`))) return false;
      return true;
    });
  }, [filters, statusFilter, students]);
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const visibleStudents = filteredStudents.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(current => Math.min(current, pageCount)); }, [pageCount]);

  const statusCards = [
    { id: 'all', title: 'Total Students', count: counts.total, note: statusFilter === 'all' ? 'Showing this list' : 'Click to filter list' },
    { id: 'active', title: 'Active Students', count: counts.active, note: statusFilter === 'active' ? 'Showing this list' : 'Click to filter list' },
    { id: 'offer', title: 'Offer Received', count: counts.offer, note: statusFilter === 'offer' ? 'Showing this list' : 'Click to filter list' },
    { id: 'closed', title: 'Closed Students', count: counts.closed, note: statusFilter === 'closed' ? 'Showing this list' : 'Click to filter list' },
  ];

  return <div className="mx-auto max-w-7xl space-y-3 pb-10">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-2xl font-bold text-slate-900">Admissions</h1><p className="mt-1 text-sm text-slate-500">Manage student admissions, course details, documents, and fee payments.</p></div>
      <div className="flex gap-2">
        <button type="button" onClick={loadStudents} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} />Refresh</button>
        {hasPermission('admissions', 'entry') && <button type="button" onClick={() => { setError(''); setNotice(''); setShowCreateModal(true); }} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"><Plus size={17} />Add Student</button>}
      </div>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{statusCards.map(card => <button type="button" key={card.id} onClick={() => { setStatusFilter(current => current === card.id ? 'all' : card.id); setPage(1); }} className={`rounded-xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${statusFilter === card.id ? 'ring-2 ring-sky-300' : ''} ${card.id === 'closed' ? 'border-sky-300 bg-sky-50/40' : card.id === 'active' ? 'border-emerald-200 bg-white' : 'border-slate-200 bg-white'}`}><p className="text-xs font-semibold uppercase tracking-wider text-slate-600">{card.title}</p><p className="mt-2 text-2xl font-bold text-slate-900">{card.count}</p><p className="mt-1 text-xs text-slate-500">{card.note}</p></button>)}</div>
    <p className="text-xs text-slate-500">These four cards filter the table. Closed is counted when intake date plus course duration has passed. Offer / Active is set on the student.</p>

    <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm md:grid-cols-2 xl:grid-cols-4">
      <input type="search" aria-label="Search students" placeholder="Search name, ID, phone, email, campus..." value={filters.query} onChange={event => { setFilters(current => ({ ...current, query: event.target.value })); setPage(1); }} className={inputClass()} />
      <select aria-label="Filter by college" value={filters.college} onChange={event => { setFilters(current => ({ ...current, college: event.target.value })); setPage(1); }} className={inputClass()}><option value="">All colleges</option>{colleges.map(college => <option key={college} value={college}>{college}</option>)}</select>
      <input type="date" aria-label="Intake start date" value={filters.from} onChange={event => { setFilters(current => ({ ...current, from: event.target.value })); setPage(1); }} className={inputClass()} />
      <input type="date" aria-label="Intake end date" value={filters.to} onChange={event => { setFilters(current => ({ ...current, to: event.target.value })); setPage(1); }} className={inputClass()} />
    </div>

    {error && !showCreateModal && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="min-w-[1250px] w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr><th className="px-3 py-3">Student Name</th><th className="px-3 py-3">Student ID</th><th className="px-3 py-3">Phone Number</th><th className="px-3 py-3">Email ID</th><th className="px-3 py-3">College Name</th><th className="px-3 py-3">Course Name</th><th className="px-3 py-3">Intake</th><th className="px-3 py-3">Campus</th><th className="px-3 py-3 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !students.length ? <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-500"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading students…</td></tr> : visibleStudents.length ? visibleStudents.map(row => <tr key={row.key} className="hover:bg-sky-50/40"><td className="px-3 py-3.5"><Link to={`/admissions/${row.leadId}?serviceIndex=${row.serviceIndex}&studentId=${row.studentId}`} className="font-medium text-slate-900 hover:text-sky-700">{row.name}</Link></td><td className="px-3 py-3.5">{row.studentId || '—'}</td><td className="px-3 py-3.5">{row.phone || '—'}</td><td className="px-3 py-3.5">{row.email || '—'}</td><td className="px-3 py-3.5">{row.college || '—'}</td><td className="px-3 py-3.5">{row.course || '—'}</td><td className="px-3 py-3.5">{formatIntake(row.intakeDate)}</td><td className="px-3 py-3.5">{row.campus || '—'}</td><td className="px-3 py-3.5"><div className="flex items-center justify-end gap-1.5"><Link to={`/admissions/${row.leadId}?serviceIndex=${row.serviceIndex}&studentId=${row.studentId}`} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Open</Link>{hasPermission('admissions', 'edit') && <button type="button" onClick={() => { setError(''); setNotice(''); setEditingRow(row); }} title="Edit admission" className="inline-flex items-center gap-1 rounded-lg border border-sky-200 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50"><Pencil size={13} />Edit</button>}{hasPermission('admissions', 'delete') && <button type="button" onClick={() => deleteAdmission(row)} title="Delete admission" className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"><Trash2 size={13} />Delete</button>}</div></td></tr>) : <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-500">{students.length ? 'No students match these filters.' : <span><GraduationCap className="mb-2 inline h-5 w-5" /><br />No admission students found.</span>}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500"><span>Showing {filteredStudents.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filteredStudents.length)} of {filteredStudents.length} filtered ({students.length} total)</span><div className="flex items-center gap-2"><button type="button" onClick={() => setPage(current => Math.max(1, current - 1))} disabled={page <= 1} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 disabled:cursor-not-allowed disabled:opacity-40">Previous</button><span className="min-w-14 text-center font-semibold text-slate-700">{page} / {pageCount}</span><button type="button" onClick={() => setPage(current => Math.min(pageCount, current + 1))} disabled={page >= pageCount} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 disabled:cursor-not-allowed disabled:opacity-40">Next</button></div></div>
    </div>
    {editingRow && <AdmissionEditModal row={editingRow} saving={saving} collegeCatalog={collegeOptions} onClose={() => !saving && setEditingRow(null)} onSave={saveAdmission} />}
    {showCreateModal && <AddAdmissionModal branches={accessibleBranches || []} user={user} activeBranchId={activeBranchId} collegeCatalog={collegeOptions} saving={saving} error={error} onClose={() => !saving && setShowCreateModal(false)} onSave={createAdmission} />}
  </div>;
}
