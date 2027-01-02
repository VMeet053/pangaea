import RejectedCountries from '../components/RejectedCountries';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { userDisplayName } from '../lib/userDisplayName';
import { useAuth } from '../lib/AuthContext';
import { User, Phone, Briefcase, Users, X, Plus, Trash2, Building2, FileText, Upload, ChevronDown } from 'lucide-react';
import { countries as defaultCountries, validatePhone } from '../lib/countries';
import { SKILLS_ASSESSMENT_BODIES, TRA_SECURITY_QUESTIONS, getAssessmentServiceType, isTraAssessmentBody } from '../lib/traOptions';
import { ADMISSION_COURSE_LEVELS, getAdmissionSubCourses, requiresAdmissionSubCourse } from '../lib/admissionCourses';

const ENGLISH_EXAMS = ['PTE Academic', 'IELTS Academic', 'IELTS General Training', 'TOEFL iBT', 'LANGUAGECERT Academic'];
const uploadCategories = ['Identity', 'Academic', 'English Test', 'Financial', 'Application', 'Visa', 'Client Agreement', 'Payment Agreement', 'Other'];
const uploadExtensions = ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'gif', 'xlsx', 'xls'];
const serviceCountryOptions = countries => [...new Map([
  ...(countries || []),
  ...defaultCountries,
  { name: 'Europe', code: 'EU', dial_code: '' },
].filter(country => country?.name && country?.code).map(country => [country.code, country])).values()]
  .sort((a, b) => a.name.localeCompare(b.name));
const countryProductLine = country => ({ US: 'USA', GB: 'UK', EU: 'EUROPE' }[country.code] || country.name.toUpperCase());

const parseErrorDetail = (detail) => {
  if (!detail) return '';
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map(d => {
      const field = d.loc ? d.loc[d.loc.length - 1] : '';
      return `${field ? field + ': ' : ''}${d.msg || JSON.stringify(d)}`;
    }).join(', ');
  }
  if (typeof detail === 'object') {
    return detail.message || detail.msg || JSON.stringify(detail);
  }
  return String(detail);
};

function AddressAutocomplete({ id, ariaLabel, value, options, onChange, onBlur, placeholder, className, loading = false }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const filteredOptions = [...new Set((options || []).map(option => String(option || '').trim()).filter(Boolean))]
    .filter(option => option.toLocaleLowerCase().includes(String(value || '').trim().toLocaleLowerCase()));

  const chooseOption = option => {
    onChange(option);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = event => {
    if (event.key === 'ArrowDown' && filteredOptions.length) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(current => current < filteredOptions.length - 1 ? current + 1 : 0);
    } else if (event.key === 'ArrowUp' && filteredOptions.length) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(current => current > 0 ? current - 1 : filteredOptions.length - 1);
    } else if (event.key === 'Enter' && open && filteredOptions.length) {
      event.preventDefault();
      chooseOption(filteredOptions[activeIndex >= 0 ? activeIndex : 0]);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return <div className="relative">
    <input
      id={id}
      aria-label={ariaLabel}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={`${id}-options`}
      aria-activedescendant={open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
      autoComplete="off"
      value={value || ''}
      onChange={event => { onChange(event.target.value); setOpen(true); setActiveIndex(-1); }}
      onFocus={() => setOpen(true)}
      onBlur={() => { setOpen(false); onBlur?.(value || ''); }}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      className={`${className} pr-9`}
    />
    <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
    {open && <div id={`${id}-options`} role="listbox" className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
      {loading ? <p className="px-3 py-2 text-xs text-slate-500">Loading suggestions…</p>
        : filteredOptions.length ? filteredOptions.map((option, index) => <button
          type="button"
          key={option}
          id={`${id}-option-${index}`}
          role="option"
          aria-selected={index === activeIndex}
          onMouseDown={event => event.preventDefault()}
          onMouseEnter={() => setActiveIndex(index)}
          onClick={() => chooseOption(option)}
          className={`block w-full px-3 py-2 text-left text-sm ${index === activeIndex ? 'bg-sky-50 text-sky-900' : 'text-slate-700 hover:bg-slate-50'}`}
        >{option}</button>)
          : <p className="px-3 py-2 text-xs text-slate-500">No matching suggestions. You can still type a custom value.</p>}
    </div>}
  </div>;
}

export default function NewLead() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const module = searchParams.get('module') || 'leads';
  const [branches, setBranches] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [countriesList, setCountriesList] = useState(defaultCountries);
  const [loading, setLoading] = useState(false);
  const [globalError, setGlobalError] = useState('');
  const [errors, setErrors] = useState({});
  const [activeTab, setActiveTab] = useState(0);
  const [isEmployer, setIsEmployer] = useState(false);
  const [clientAgreement, setClientAgreement] = useState(null);
  const [leadFiles, setLeadFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [createdLeadId, setCreatedLeadId] = useState('');
  const createdLeadRef = useRef('');
  const completedUploads = useRef(new Set());
  const fileSequence = useRef(0);

  const addLeadFiles = (event, category) => {
    const files = Array.from(event.target.files || []);
    const valid = file => uploadExtensions.includes(file.name.split('.').pop().toLowerCase()) && file.size <= 10 * 1024 * 1024;
    const rejected = files.filter(file => !valid(file));
    setFileError(rejected.length ? `Unsupported or over 10 MB: ${rejected.map(file => file.name).join(', ')}` : '');
    const additions = files.filter(valid).map(file => ({ id: ++fileSequence.current, file, category }));
    setLeadFiles(current => [...current, ...additions]);
    event.target.value = '';
  };
  const [paymentDetails, setPaymentDetails] = useState({
    tokenAmount: '', tokenDueDate: '', visaGrantAmount: '', visaGrantDueDate: '',
    paymentCurrency: '', remainingAmount: '', remainingDueDate: '',
  });

  const [addressStates, setAddressStates] = useState({});
  const [addressCities, setAddressCities] = useState({});
  const [loadingStates, setLoadingStates] = useState({});
  const [loadingCities, setLoadingCities] = useState({});
  const stateRequestIds = useRef({});
  const stateRequestSequence = useRef(0);
  const cityRequestIds = useRef({});
  const cityRequestSequence = useRef(0);

  const defaultService = {
    serviceType: '',
    productLine: '',
    customServiceName: '',
    workPermitType: '',
    skillsAssessmentBody: '',
    englishExam: '',
    englishExamCountry: '',
    admissionCourse: '',
    admissionSubCourse: '',
    admissionCountry: '',
    courseName: '',
    assignTo: user?._id || '',
    leadStatus: 'NEW',
    leadQuality: '',
    source: 'WEBSITE',
    comments: '',
    traId: '',
    traPassword: '',
    traSecurityQuestion: '',
    traSecurityAnswer: '',
    traSecurityQA: [],
  };

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    gender: '',
    dateOfBirth: '',
    source: 'WEBSITE',
    visaExpiryDate: '',
    maritalStatus: '',
    passportNumber: '',
    tags: '',
    countryOfPassport: '',
    passportIssueDate: '',
    passportExpiryDate: '',
    passportIssuePlace: '',
    placeOfBirth: '',
    preferredVisa: '',
    serviceType: '',
    skillsAssessmentBody: '',
    traId: '',
    traPassword: '',
    traSecurityQuestion: '',
    traSecurityAnswer: '',
    traSecurityQA: [{ question: '', answer: '', custom: false }],
    currentVisaType: '',
    travelledCountries: '',
    visaRejected: 'No',
    visaRejectedCountries: [],

    phoneNumbers: [
      { contactType: 'Personal', contactCode: '+91', contactNumber: '', isPreferred: true }
    ],
    emailAddresses: [
      { emailType: 'Personal', emailAddress: '', isPreferred: true }
    ],
    addresses: [
      { addressType: 'Permanent', isDefault: true, addressLine1: '', addressLine2: '', country: '', state: '', city: '', zipcode: '' }
    ],
    facebookLink: '',
    twitterLink: '',
    instagramLink: '',
    youtubeLink: '',
    linkedinLink: '',

    branchId: user?.branchId && user.branchId !== 'None' ? user.branchId : '',
    services: [defaultService],

    secondaryRelationship: '',
    secondaryFirstName: '',
    secondaryLastName: '',
    secondaryDob: '',
    secondaryPassport: '',
    secondaryContactCode: '+91',
    secondaryContactNumber: '',
    secondaryEmail: '',
    secondaryAddress: '',
    secondaryApplicants: [],
    consentContact: true,

    // Employer Fields
    companyName: '',
    companyRegNumber: '',
    companyRegDate: '',
    companyStatus: 'Active',
    companyEmail: '',
    companyPhone: '',
    companyWebsite: '',
    companyAddress: '',
    primaryContactName: '',
    primaryContactEmail: '',
    primaryContactPhone: '',
    employerSecondaryContactName: '',
    employerSecondaryContactEmail: '',
    employerSecondaryContactPhone: '',
  });

  useEffect(() => {
    const fetchMeta = async () => {
      try {
        const [branchRes, usersRes, countriesRes] = await Promise.all([
          axios.get('/api/meta/branches').catch(err => {
            console.error("Could not fetch branches", err);
            return { data: [] };
          }),
          axios.get('/api/users').catch(err => {
            console.error("Could not fetch users", err);
            return { data: [] };
          }),
          axios.get('/api/meta/countries').catch(err => {
            console.error("Could not fetch countries", err);
            return { data: [] };
          })
        ]);
        setBranches(branchRes.data || []);

        let fetchedUsers = usersRes.data || [];
        if (fetchedUsers.length === 0 && user) {
          fetchedUsers = [user];
        }
        setUsersList(fetchedUsers);
        if (countriesRes && countriesRes.data && countriesRes.data.length > 0) {
          setCountriesList(countriesRes.data);
        }
      } catch (err) {
        console.error("Could not fetch metadata", err);
      }
    };
    fetchMeta();
  }, [user]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const val = type === 'checkbox' ? checked : value;
    const preferredVisaServiceType = name === 'preferredVisa'
      ? (val === 'TRA' ? 'TRA' : formData.serviceType === 'TRA' ? '' : formData.serviceType)
      : formData.serviceType;
    const traFields = name === 'preferredVisa'
      ? (val === 'TRA' ? { serviceType: 'TRA' } : {
          serviceType: preferredVisaServiceType, traSecurityQA: [{ question: '', answer: '', custom: false }],
          skillsAssessmentBody: '', traId: '', traPassword: '', traSecurityQuestion: '', traSecurityAnswer: '',
        })
      : {};
    setFormData({ ...formData, [name]: val, ...traFields, ...(name === 'visaRejected' && val !== 'Yes' ? { visaRejectedCountries: [] } : {}) });
    if (errors[name]) setErrors({ ...errors, [name]: null });
  };

  const updateTraSecurityQA = (index, changes) => setFormData(current => {
    const rows = current.traSecurityQA?.length ? [...current.traSecurityQA] : [{ question: '', answer: '', custom: false }];
    rows[index] = { ...rows[index], ...changes };
    return { ...current, traSecurityQA: rows, traSecurityQuestion: rows[0]?.question || '', traSecurityAnswer: rows[0]?.answer || '' };
  });

  const handleAgreementChange = (event) => {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setClientAgreement(null);
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setGlobalError('Client Agreement must be a PDF file.');
      event.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setGlobalError('Client Agreement PDF must be 10 MB or smaller.');
      event.target.value = '';
      return;
    }
    setGlobalError('');
    setClientAgreement(file);
  };

  const agreementPayload = () => {
    const preferredPhone = formData.phoneNumbers.find(p => p.isPreferred) || formData.phoneNumbers[0];
    const preferredEmail = formData.emailAddresses.find(e => e.isPreferred) || formData.emailAddresses[0];
    return {
      ...formData, ...paymentDetails,
      fullName: isEmployer ? formData.companyName : `${formData.firstName} ${formData.lastName}`.trim(),
      phone: isEmployer ? formData.companyPhone : `${preferredPhone?.contactCode || ''} ${preferredPhone?.contactNumber || ''}`.trim(),
      email: isEmployer ? formData.companyEmail : preferredEmail?.emailAddress || '',
      address: isEmployer ? formData.companyAddress : undefined,
      serviceType: formData.services?.[0]?.productLine || '',
    };
  };

  const createAgreementFile = async (kind) => {
    const response = await axios.post(`/api/documents/agreements/${kind}/preview`, agreementPayload(), { responseType: 'blob' });
    return new File([response.data], `${kind}-agreement.pdf`, { type: 'application/pdf' });
  };

  const previewAgreement = async (kind) => {
    try {
      setGlobalError('');
      const file = kind === 'client' && clientAgreement ? clientAgreement : await createAgreementFile(kind);
      const url = URL.createObjectURL(file);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setGlobalError(parseErrorDetail(err.response?.data?.detail) || 'Could not generate agreement preview.');
    }
  };

  const downloadAgreement = async (kind) => {
    try {
      setGlobalError('');
      const file = kind === 'client' && clientAgreement ? clientAgreement : await createAgreementFile(kind);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setGlobalError('Could not download the agreement PDF. Please try again.');
    }
  };

  const addPhoneNumber = () => {
    setFormData({
      ...formData,
      phoneNumbers: [...formData.phoneNumbers, { contactType: 'Personal', contactCode: '+91', contactNumber: '', isPreferred: false }]
    });
  };

  const removePhoneNumber = (index) => {
    if (formData.phoneNumbers.length > 1) {
      const isWasPreferred = formData.phoneNumbers[index].isPreferred;
      const newPhoneNumbers = formData.phoneNumbers.filter((_, i) => i !== index);
      if (isWasPreferred && newPhoneNumbers.length > 0) {
        newPhoneNumbers[0].isPreferred = true;
      }
      setFormData({ ...formData, phoneNumbers: newPhoneNumbers });
    }
  };

  const handlePhoneNumberChange = (index, field, value) => {
    const newPhoneNumbers = formData.phoneNumbers.map((pn, i) => {
      if (i === index) {
        return { ...pn, [field]: value };
      }
      if (field === 'isPreferred' && value === true) {
        return { ...pn, isPreferred: false };
      }
      return pn;
    });
    setFormData({ ...formData, phoneNumbers: newPhoneNumbers });
    if (errors[`phoneNumbers_${index}_${field}`]) {
      setErrors({ ...errors, [`phoneNumbers_${index}_${field}`]: null });
    }
  };

  const addEmailAddress = () => {
    setFormData({
      ...formData,
      emailAddresses: [...formData.emailAddresses, { emailType: 'Personal', emailAddress: '', isPreferred: false }]
    });
  };

  const removeEmailAddress = (index) => {
    if (formData.emailAddresses.length > 1) {
      const isWasPreferred = formData.emailAddresses[index].isPreferred;
      const newEmailAddresses = formData.emailAddresses.filter((_, i) => i !== index);
      if (isWasPreferred && newEmailAddresses.length > 0) {
        newEmailAddresses[0].isPreferred = true;
      }
      setFormData({ ...formData, emailAddresses: newEmailAddresses });
    }
  };

  const handleEmailAddressChange = (index, field, value) => {
    const newEmails = formData.emailAddresses.map((em, i) => {
      if (i === index) {
        return { ...em, [field]: value };
      }
      if (field === 'isPreferred' && value === true) {
        return { ...em, isPreferred: false };
      }
      return em;
    });
    setFormData({ ...formData, emailAddresses: newEmails });
    if (errors[`emailAddresses_${index}_${field}`]) {
      setErrors({ ...errors, [`emailAddresses_${index}_${field}`]: null });
    }
  };

  const addAddress = () => {
    setFormData({
      ...formData,
      addresses: [...formData.addresses, { addressType: 'Permanent', isDefault: false, addressLine1: '', addressLine2: '', country: '', state: '', city: '', zipcode: '' }]
    });
  };

  const removeAddress = (index) => {
    if (formData.addresses.length > 1) {
      const isWasDefault = formData.addresses[index].isDefault;
      const newAddresses = formData.addresses.filter((_, i) => i !== index);
      if (isWasDefault && newAddresses.length > 0) {
        newAddresses[0].isDefault = true;
      }
      setFormData({ ...formData, addresses: newAddresses });

      // Shift states and cities cache index keys
      setAddressStates(prev => {
        const next = {};
        let newIdx = 0;
        for (let i = 0; i < formData.addresses.length; i++) {
          if (i !== index) {
            if (prev[i]) next[newIdx] = prev[i];
            newIdx++;
          }
        }
        return next;
      });
      setAddressCities(prev => {
        const next = {};
        let newIdx = 0;
        for (let i = 0; i < formData.addresses.length; i++) {
          if (i !== index) {
            if (prev[i]) next[newIdx] = prev[i];
            newIdx++;
          }
        }
        return next;
      });
      stateRequestIds.current = {};
      cityRequestIds.current = {};
      setLoadingStates({});
      setLoadingCities({});
    }
  };

  const handleAddressChange = async (index, field, value) => {
    let newAddresses = [...formData.addresses];

    if (field === 'country') {
      const stateRequestId = ++stateRequestSequence.current;
      stateRequestIds.current[index] = stateRequestId;
      cityRequestIds.current[index] = ++cityRequestSequence.current;
      newAddresses[index] = {
        ...newAddresses[index],
        country: value,
        state: '',
        city: ''
      };
      setFormData({ ...formData, addresses: newAddresses });
      setAddressCities(prev => ({ ...prev, [index]: [] }));
      setAddressStates(prev => ({ ...prev, [index]: [] }));
      setErrors(prev => ({ ...prev, [`addresses_${index}_country`]: null, [`addresses_${index}_state`]: null, [`addresses_${index}_city`]: null }));

      if (value) {
        setLoadingStates(prev => ({ ...prev, [index]: true }));
        try {
          const res = await axios.post('/api/meta/states', { country: value });
          setAddressStates(prev => stateRequestIds.current[index] === stateRequestId ? { ...prev, [index]: res.data.states || [] } : prev);
        } catch (err) {
          console.error("Error fetching states", err);
          setAddressStates(prev => stateRequestIds.current[index] === stateRequestId ? { ...prev, [index]: [] } : prev);
        } finally {
          setLoadingStates(prev => stateRequestIds.current[index] === stateRequestId ? { ...prev, [index]: false } : prev);
        }
      } else {
        setAddressStates(prev => ({ ...prev, [index]: [] }));
        setLoadingStates(prev => ({ ...prev, [index]: false }));
      }
      return;
    } else if (field === 'state') {
      cityRequestIds.current[index] = ++cityRequestSequence.current;
      newAddresses[index] = {
        ...newAddresses[index],
        state: value,
        city: ''
      };
      setAddressCities(prev => ({ ...prev, [index]: [] }));
    } else if (field === 'isDefault' && value === true) {
      newAddresses = newAddresses.map((addr, i) => {
        if (i === index) return { ...addr, isDefault: true };
        return { ...addr, isDefault: false };
      });
    } else {
      newAddresses[index] = {
        ...newAddresses[index],
        [field]: value
      };
    }

    setFormData({ ...formData, addresses: newAddresses });

    const newErrors = { ...errors };
    if (newErrors[`addresses_${index}_${field}`]) {
      newErrors[`addresses_${index}_${field}`] = null;
    }
    if (field === 'state') {
      newErrors[`addresses_${index}_city`] = null;
    }

    setErrors(newErrors);
  };

  const handleServiceChange = (index, field, value) => {
    const newServices = [...formData.services];
    const service = { ...newServices[index] };
    if (field === 'serviceType') {
      service.serviceType = value;
      service.productLine = value === 'Other' ? 'OTHER' : '';
      service.customServiceName = '';
      service.workPermitType = '';
      service.skillsAssessmentBody = '';
      service.englishExam = '';
      service.englishExamCountry = '';
      service.admissionCourse = '';
      service.admissionSubCourse = '';
      service.admissionCountry = '';
      service.courseName = '';
    } else {
      service[field] = value;
      if (field === 'skillsAssessmentBody') {
        service.productLine = isTraAssessmentBody(value) ? 'AUSTRALIA' : '';
      }
      if (field === 'englishExam') service.productLine = value;
      if (field === 'admissionCourse') service.productLine = value;
      if (field === 'admissionCourse') {
        service.admissionSubCourse = '';
        service.courseName = '';
      }
      if (field === 'admissionSubCourse') {
        service.productLine = value || service.admissionCourse;
        service.courseName = value;
      }
    }
    newServices[index] = service;
    setFormData({
      ...formData,
      services: newServices,
      ...(field === 'skillsAssessmentBody' && index === 0 ? { skillsAssessmentBody: value } : {}),
    });
    setErrors(current => Object.fromEntries(Object.entries(current).filter(([key]) =>
      field === 'serviceType'
        ? !key.startsWith(`service_${index}_`)
        : key !== `service_${index}_${field}`
    )));
  };

  const loadCitiesForAddressState = async (index, stateValue) => {
    const country = formData.addresses[index]?.country;
    const state = String(stateValue || '').trim();
    if (!country || !state) {
      setAddressCities(prev => ({ ...prev, [index]: [] }));
      setLoadingCities(prev => ({ ...prev, [index]: false }));
      return;
    }

    const requestId = ++cityRequestSequence.current;
    cityRequestIds.current[index] = requestId;
    setLoadingCities(prev => ({ ...prev, [index]: true }));
    try {
      const res = await axios.post('/api/meta/cities', { country, state });
      if (cityRequestIds.current[index] === requestId) {
        setAddressCities(prev => ({ ...prev, [index]: res.data.cities || [] }));
      }
    } catch (err) {
      console.error('Error fetching cities', err);
      if (cityRequestIds.current[index] === requestId) setAddressCities(prev => ({ ...prev, [index]: [] }));
    } finally {
      if (cityRequestIds.current[index] === requestId) setLoadingCities(prev => ({ ...prev, [index]: false }));
    }
  };

  const addService = () => {
    setFormData({ ...formData, services: [...formData.services, { ...defaultService }] });
  };

  const removeService = (index) => {
    if (formData.services.length > 1) {
      const newServices = formData.services.filter((_, i) => i !== index);
      setFormData({ ...formData, services: newServices });
    }
  };

  const handleSecondaryApplicantChange = (index, field, value) => {
    const newApplicants = [...formData.secondaryApplicants];
    newApplicants[index][field] = value;
    setFormData({ ...formData, secondaryApplicants: newApplicants });
  };

  const addSecondaryApplicant = () => {
    setFormData({
      ...formData,
      secondaryApplicants: [
        ...formData.secondaryApplicants,
        {
          secondaryRelationship: '',
          secondaryFirstName: '',
          secondaryLastName: '',
          secondaryDob: '',
          secondaryPassport: '',
          secondaryContactCode: '+91',
          secondaryContactNumber: '',
          secondaryEmail: '',
          secondaryAddress: ''
        }
      ]
    });
  };

  const removeSecondaryApplicant = (index) => {
    const newApplicants = formData.secondaryApplicants.filter((_, i) => i !== index);
    setFormData({ ...formData, secondaryApplicants: newApplicants });
  };

  const validateTab = (tabIndex) => {
    const newErrors = {};
    if (tabIndex === 0 && formData.preferredVisa === 'TRA' && !formData.skillsAssessmentBody) {
      newErrors.skillsAssessmentBody = 'Select a skills assessment body';
    }

    if (!isEmployer) {
      if (tabIndex === 0) {
        if (formData.visaRejected === 'Yes' && !formData.visaRejectedCountries?.length) {
          newErrors.visaRejectedCountries = 'Select at least one country';
        }
        for (const [field, label] of Object.entries({"firstName":"First Name","lastName":"Last Name","gender":"Gender","dateOfBirth":"Date of Birth","maritalStatus":"Marital Status","passportNumber":"Passport Number","tags":"Tags/Label","countryOfPassport":"Country of Passport","passportIssueDate":"Passport Issue Date","passportExpiryDate":"Passport Expiry Date","passportIssuePlace":"Passport Issue Place","placeOfBirth":"Place of Birth"})) {
          if (!String(formData[field] || '').trim()) newErrors[field] = label + ' is required';
        }

        if (!formData.firstName.trim()) {
          newErrors.firstName = 'First Name is required';
        } else if (!/^[A-Za-z\s]+$/.test(formData.firstName.trim())) {
          newErrors.firstName = 'First Name must contain only letters';
        }
        if (!formData.gender) newErrors.gender = 'Gender is required';

        if (formData.passportNumber) {
          if (!/^[A-Z0-9]{3,15}$/i.test(formData.passportNumber.trim())) {
            newErrors.passportNumber = 'Passport must be 3-15 alphanumeric characters';
          }
          if (formData.passportExpiryDate) {
            if (new Date(formData.passportExpiryDate) <= new Date()) {
              newErrors.passportExpiryDate = 'Expiry date must be in the future';
            }
          }
        }
      } else if (tabIndex === 1) {
        if (!formData.phoneNumbers || formData.phoneNumbers.length === 0) {
          newErrors.phoneNumbers = 'At least one contact number is required';
        } else {
          formData.phoneNumbers.forEach((pn, index) => {
            const check = validatePhone(pn.contactCode, pn.contactNumber);
            if (!check.isValid) {
              newErrors[`phoneNumbers_${index}_contactNumber`] = check.error;
            }
          });
        }
        if (!formData.emailAddresses || formData.emailAddresses.length === 0) {
          newErrors.emailAddresses = 'At least one email address is required';
        } else {
          formData.emailAddresses.forEach((em, index) => {
            if (!em.emailAddress.trim()) {
              newErrors[`emailAddresses_${index}_emailAddress`] = 'Required';
            } else if (!/^[\w-\.]+@([\w-]+\.)+[\w-]{2,4}$/.test(em.emailAddress.trim())) {
              newErrors[`emailAddresses_${index}_emailAddress`] = 'Invalid format';
            }
          });
        }
        if (formData.addresses) {
          formData.addresses.forEach((addr, index) => {
            if (addr.addressLine1 || addr.city || addr.zipcode || addr.state || addr.country) {
              if (!addr.addressLine1.trim()) {
                newErrors[`addresses_${index}_addressLine1`] = 'Area is required';
              }
              if (!addr.country) {
                newErrors[`addresses_${index}_country`] = 'Country is required';
              }
              if (addressStates[index] && addressStates[index].length > 0 && !addr.state) {
                newErrors[`addresses_${index}_state`] = 'State is required';
              }
              if (addressCities[index] && addressCities[index].length > 0 && !addr.city) {
                newErrors[`addresses_${index}_city`] = 'City is required';
              }
            }
          });
        }
      } else if (tabIndex === 2) {
        if (!formData.branchId) newErrors.branchId = 'Branch is required';
        formData.services.forEach((srv, idx) => {
          if (!srv.serviceType) newErrors[`service_${idx}_serviceType`] = 'Required';
          if (srv.serviceType === 'TRA' && !srv.skillsAssessmentBody) newErrors[`service_${idx}_skillsAssessmentBody`] = 'Select a skills assessment body';
          else if (srv.serviceType === 'TRA' && !isTraAssessmentBody(srv.skillsAssessmentBody) && !srv.productLine) newErrors[`service_${idx}_productLine`] = 'Select a country';
          else if (srv.serviceType === 'English Exams') {
            if (!srv.englishExam) newErrors[`service_${idx}_englishExam`] = 'Select an English exam';
            if (!srv.englishExamCountry) newErrors[`service_${idx}_englishExamCountry`] = 'Select a country';
          } else if (srv.serviceType === 'Admission') {
            if (!srv.admissionCourse) newErrors[`service_${idx}_admissionCourse`] = 'Select an admission course';
            if (requiresAdmissionSubCourse(srv.admissionCourse) && !srv.admissionSubCourse) newErrors[`service_${idx}_admissionSubCourse`] = 'Select a course';
            if (!srv.admissionCountry) newErrors[`service_${idx}_admissionCountry`] = 'Select a country';
          } else if (srv.serviceType === 'Other') {
            if (!srv.customServiceName?.trim()) newErrors[`service_${idx}_customServiceName`] = 'Service name is required';
          } else if (srv.serviceType && srv.serviceType !== 'TRA' && !srv.productLine) {
            newErrors[`service_${idx}_productLine`] = 'Required';
          }
          if (!srv.assignTo) newErrors[`service_${idx}_assignTo`] = 'Required';
          if (!srv.leadStatus) newErrors[`service_${idx}_leadStatus`] = 'Required';
          if (!srv.leadQuality) newErrors[`service_${idx}_leadQuality`] = 'Required';
        });
      } else if (tabIndex === 3) {
        formData.secondaryApplicants.forEach((sa, index) => {
          if (sa.secondaryContactNumber && sa.secondaryContactNumber.trim()) {
            const check = validatePhone(sa.secondaryContactCode, sa.secondaryContactNumber);
            if (!check.isValid) {
              newErrors[`secondary_${index}_secondaryContactNumber`] = check.error;
            }
          }
          if (sa.secondaryEmail && sa.secondaryEmail.trim()) {
            if (!/^[\w-\.]+@([\w-]+\.)+[\w-]{2,4}$/.test(sa.secondaryEmail.trim())) {
              newErrors[`secondary_${index}_secondaryEmail`] = 'Invalid format';
            }
          }
        });
      }
    } else {
      if (tabIndex === 0) {
        if (!formData.companyName.trim()) newErrors.companyName = 'Company Name is required';
        if (!formData.companyEmail.trim()) newErrors.companyEmail = 'Company Email is required';
      } else if (tabIndex === 1) {
        if (!formData.primaryContactName.trim()) newErrors.primaryContactName = 'Primary Contact Name is required';
        if (!formData.primaryContactPhone.trim()) newErrors.primaryContactPhone = 'Primary Contact Phone is required';
      } else if (tabIndex === 2) {
        if (!formData.branchId) newErrors.branchId = 'Branch is required';
        formData.services.forEach((srv, idx) => {
          if (!srv.serviceType) newErrors[`service_${idx}_serviceType`] = 'Required';
          if (srv.serviceType === 'TRA' && !srv.skillsAssessmentBody) newErrors[`service_${idx}_skillsAssessmentBody`] = 'Select a skills assessment body';
          else if (srv.serviceType === 'TRA' && !isTraAssessmentBody(srv.skillsAssessmentBody) && !srv.productLine) newErrors[`service_${idx}_productLine`] = 'Select a country';
          else if (srv.serviceType === 'English Exams') {
            if (!srv.englishExam) newErrors[`service_${idx}_englishExam`] = 'Select an English exam';
            if (!srv.englishExamCountry) newErrors[`service_${idx}_englishExamCountry`] = 'Select a country';
          } else if (srv.serviceType === 'Admission') {
            if (!srv.admissionCourse) newErrors[`service_${idx}_admissionCourse`] = 'Select an admission course';
            if (requiresAdmissionSubCourse(srv.admissionCourse) && !srv.admissionSubCourse) newErrors[`service_${idx}_admissionSubCourse`] = 'Select a course';
            if (!srv.admissionCountry) newErrors[`service_${idx}_admissionCountry`] = 'Select a country';
          } else if (srv.serviceType === 'Other') {
            if (!srv.customServiceName?.trim()) newErrors[`service_${idx}_customServiceName`] = 'Service name is required';
          } else if (srv.serviceType && srv.serviceType !== 'TRA' && !srv.productLine) {
            newErrors[`service_${idx}_productLine`] = 'Required';
          }
          if (!srv.assignTo) newErrors[`service_${idx}_assignTo`] = 'Required';
          if (!srv.leadStatus) newErrors[`service_${idx}_leadStatus`] = 'Required';
          if (!srv.leadQuality) newErrors[`service_${idx}_leadQuality`] = 'Required';
        });
      }
    }

    if (!isEmployer && tabIndex === 1) {
      const requireRows = (rows, prefix, fields) => {
        if (!rows?.length) newErrors[prefix] = 'At least one ' + prefix + ' entry is required';
        (rows || []).forEach((row, index) => {
          for (const [field, label] of Object.entries(fields)) {
            if (!String(row[field] || '').trim()) newErrors[prefix + '_' + index + '_' + field] = label + ' is required (entry ' + (index + 1) + ')';
          }
        });
      };
      requireRows(formData.phoneNumbers, 'phoneNumbers', { contactType: 'Contact type', contactCode: 'Dial code', contactNumber: 'Contact number' });
      requireRows(formData.emailAddresses, 'emailAddresses', { emailType: 'Email type', emailAddress: 'Email address' });
      requireRows(formData.addresses, 'addresses', { addressType: 'Address type', country: 'Country', state: 'State', city: 'City', addressLine1: 'Street address', addressLine2: 'Address line 2', zipcode: 'Zipcode/Pincode' });
    }
    if (tabIndex === 2 && !formData.services?.length) newErrors.services = 'At least one service is required';
    if (!isEmployer && tabIndex === 3) {
      formData.secondaryApplicants.forEach((applicant, index) => {
        for (const [field, label] of Object.entries({ secondaryRelationship: 'Relationship', secondaryFirstName: 'First name', secondaryLastName: 'Last name', secondaryDob: 'Date of birth', secondaryPassport: 'Passport number', secondaryContactCode: 'Dial code', secondaryContactNumber: 'Contact number' })) {
          if (!String(applicant[field] || '').trim()) newErrors['secondary_' + index + '_' + field] = label + ' is required (applicant ' + (index + 1) + ')';
        }
      });
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateAndNext = () => {
    if (validateTab(activeTab)) {
      setGlobalError('');
      setActiveTab(activeTab + 1);
    } else {
      setGlobalError('Please fill all required fields correctly.');
    }
  };

  const handleSave = async () => {
    // A lead submitted with documents must include the required lead details.
    const lastTab = searchParams.get('documents') === '1' || tabs[activeTab]?.name === 'Documents' ? tabs.length - 1 : activeTab;
    for (let i = 0; i <= lastTab; i++) {
      if (!validateTab(i)) {
        setActiveTab(i);
        setGlobalError('Please fill all required fields correctly.');
        return;
      }
    }

    setLoading(true);
    setGlobalError('');

    // The primary service fields should map to the root of the Lead object for backward compatibility
    const services = formData.services.map(service => {
      if (service.serviceType !== 'TRA') return { ...service, source: formData.source || service.source || 'WEBSITE' };
      const hasCredentials = Boolean(service.skillsAssessmentBody && service.skillsAssessmentBody === formData.skillsAssessmentBody);
      return {
        ...service,
        source: formData.source || service.source || 'WEBSITE',
        productLine: isTraAssessmentBody(service.skillsAssessmentBody) ? 'AUSTRALIA' : service.productLine,
        serviceType: getAssessmentServiceType(service.skillsAssessmentBody),
        ...(hasCredentials ? {
          traId: formData.traId,
          traPassword: formData.traPassword,
          traSecurityQA: (formData.traSecurityQA || []).map(({ question, answer }) => ({ question, answer })).filter(item => item.question || item.answer),
          traSecurityQuestion: formData.traSecurityQuestion,
          traSecurityAnswer: formData.traSecurityAnswer,
        } : {}),
      };
    });
    const primaryService = services[0];
    const hasAssessmentCredentials = Boolean(formData.skillsAssessmentBody);

    let payload = {
      ...formData,
      services,
      traSecurityQA: hasAssessmentCredentials
        ? (formData.traSecurityQA || []).map(({ question, answer }) => ({ question, answer })).filter(item => item.question || item.answer)
        : [],
      traId: hasAssessmentCredentials ? formData.traId : '',
      traPassword: hasAssessmentCredentials ? formData.traPassword : '',
      traSecurityQuestion: hasAssessmentCredentials ? formData.traSecurityQuestion : '',
      traSecurityAnswer: hasAssessmentCredentials ? formData.traSecurityAnswer : '',
      ...paymentDetails,
      isEmployer,
      tags: formData.tags ? formData.tags.split(',').map(t => t.trim()) : [],
      productLine: primaryService.productLine,
      serviceType: primaryService.serviceType,
      workPermitType: primaryService.workPermitType || undefined,
      skillsAssessmentBody: primaryService.skillsAssessmentBody || formData.skillsAssessmentBody,
      assignTo: primaryService.assignTo,
      ownerId: primaryService.assignTo,
      leadStatus: primaryService.leadStatus,
      leadQuality: primaryService.leadQuality,
      source: formData.source || primaryService.source || 'WEBSITE',
      notes: primaryService.comments,
    };

    if (isEmployer) {
      payload.fullName = formData.companyName.trim();
      payload.email = formData.companyEmail.trim();
      payload.phone = formData.companyPhone.trim();
    } else {
      payload.fullName = `${formData.firstName} ${formData.lastName}`.trim();
      const prefPhone = formData.phoneNumbers.find(p => p.isPreferred) || formData.phoneNumbers[0];
      payload.phone = prefPhone && prefPhone.contactNumber ? `${prefPhone.contactCode} ${prefPhone.contactNumber}`.trim() : '';
      const prefEmail = formData.emailAddresses.find(e => e.isPreferred) || formData.emailAddresses[0];
      payload.email = prefEmail ? prefEmail.emailAddress.trim() : '';
    }

    try {
      let leadId = createdLeadRef.current;
      if (!leadId) {
        const { data } = await axios.post('/api/leads', payload, { params: { module } });
        leadId = data.id;
        createdLeadRef.current = leadId;
        setCreatedLeadId(leadId);
      }
      for (const kind of ['client', 'payment']) {
        const uploadKey = `agreement-${kind}`;
        if (completedUploads.current.has(uploadKey)) continue;
        const title = kind === 'client' ? 'Client Agreement' : 'Payment Agreement';
        if (leadFiles.some(item => item.category === title)) continue;
        const file = kind === 'client' && clientAgreement ? clientAgreement : await createAgreementFile(kind);
        const agreementData = new FormData();
        agreementData.append('name', title);
        agreementData.append('category', title);
        agreementData.append('file', file);
        await axios.post(`/api/documents/lead/${leadId}`, agreementData, { params: { module } });
        completedUploads.current.add(uploadKey);
      }
      for (const { id, file, category } of leadFiles) {
        const uploadKey = `file-${id}`;
        if (completedUploads.current.has(uploadKey)) continue;
        const data = new FormData();
        data.append('file', file);
        data.append('name', file.name);
        data.append('category', category);
        data.append('serviceIndex', '0');
        await axios.post(`/api/documents/lead/${leadId}`, data, { params: { module } });
        completedUploads.current.add(uploadKey);
      }
      if (module === 'tra') {
        navigate(`/tra/${leadId}?serviceType=TRA&workspace=TRA`);
      } else if (module === 'skill_assessment') {
        const serviceIndex = (payload.services || []).findIndex(service => {
          const body = service.skillsAssessmentBody || service.assessmentBody || service.mainAssessment;
          return String(service.serviceType || '').toLowerCase().includes('skill assessment')
            || (String(service.serviceType || '').toUpperCase() === 'TRA' && body && !isTraAssessmentBody(body));
        });
        navigate(`/skill-assessment/${leadId}${serviceIndex >= 0 ? `?serviceIndex=${serviceIndex}` : ''}`);
      } else {
        navigate(`/leads/${leadId}`);
      }
    } catch (err) {
      setGlobalError(parseErrorDetail(err.response?.data?.detail) || (createdLeadRef.current ? 'A document could not be uploaded. Retry the remaining uploads.' : 'Failed to create lead.'));
    } finally {
      setLoading(false);
    }
  };

  const individualTabs = [
    { name: 'Personal Info', icon: User },
    { name: 'Contact Info', icon: Phone },
    { name: 'Service Info', icon: Briefcase },
    { name: 'Secondary Applicant', icon: Users },
    { name: 'Client Agreement', icon: FileText },
    { name: 'Payment Agreement', icon: FileText },
    { name: 'Documents', icon: Upload },
  ];

  const employerTabs = [
    { name: 'Company Info', icon: Building2 },
    { name: 'Contact Info', icon: Phone },
    { name: 'Service Info', icon: Briefcase },
    { name: 'Client Agreement', icon: FileText },
    { name: 'Payment Agreement', icon: FileText },
    { name: 'Documents', icon: Upload },
  ];

  const tabs = isEmployer ? employerTabs : individualTabs;

  const getInputClass = (errorKey) =>
    `mt-1 block w-full rounded-lg border py-2.5 px-3 text-sm focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white ${errors[errorKey] ? 'border-red-500 bg-red-50' : 'border-slate-300'
    }`;
  const labelClass = "block text-xs font-semibold text-slate-500 mb-0.5";

  const documentPicker = <section className="space-y-4 rounded-xl border border-sky-200 bg-sky-50/40 p-4 sm:p-5">
    <div>
      <h3 className="flex items-center gap-2 font-bold text-sky-900"><Upload size={19} /> Lead documents</h3>
      <p className="mt-1 text-sm text-slate-600">Choose files for each category. They will upload when the lead is saved. PDF, Word, Excel and image files up to 10 MB each are supported.</p>
    </div>
    {fileError && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-800">{fileError}</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      {uploadCategories.map(category => <div key={category} className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-slate-700">{category} documents</span>
          <label className="cursor-pointer rounded-md border border-sky-200 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50">
            + Add files
            <input type="file" multiple accept={uploadExtensions.map(extension => `.${extension}`).join(',')} className="sr-only" onChange={event => addLeadFiles(event, category)} />
          </label>
        </div>
        {leadFiles.filter(item => item.category === category).map(item => <div key={item.id} className="mt-2 flex items-center gap-2 text-xs text-slate-600">
          <FileText size={14} className="shrink-0 text-sky-700" />
          <span className="min-w-0 flex-1 break-all">{item.file.name}</span>
          <button type="button" aria-label={`Remove ${item.file.name}`} onClick={() => setLeadFiles(current => current.filter(file => file.id !== item.id))} className="text-rose-700 hover:underline">Remove</button>
        </div>)}
      </div>)}
    </div>
  </section>;

  if (createdLeadId) return <div className="mx-auto max-w-xl space-y-4 rounded-xl border border-sky-200 bg-white p-6">
    <h2 className="text-lg font-bold text-sky-900">Lead created</h2>
    {loading ? <p className="text-sm text-slate-600">Uploading documents. Please keep this page open.</p> : <>
      {globalError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{globalError}</p>}
      <p className="text-sm text-slate-600">The lead has been saved. Retry to upload the remaining documents, or open the lead to manage them.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={handleSave} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white">Retry uploads</button>
        <button type="button" onClick={() => navigate(`/leads/${createdLeadId}?tab=documents`)} className="rounded-lg border border-sky-200 px-4 py-2 text-sm font-semibold text-sky-700">Open lead</button>
      </div>
    </>}
  </div>;

  return (
    <div className="max-w-5xl mx-auto pb-20">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-bold text-sky-900">NEW LEAD</h2>

        <div className="flex items-center space-x-6">
          <label className="flex items-center space-x-2 cursor-pointer bg-white px-3 py-1.5 rounded-full border border-slate-200 shadow-sm">
            <div className="relative">
              <input type="checkbox" className="sr-only" checked={isEmployer} onChange={(e) => {
                setIsEmployer(e.target.checked);
                setActiveTab(0);
                setErrors({});
                setGlobalError('');
              }} />
              <div className={`block w-10 h-6 rounded-full transition-colors ${isEmployer ? 'bg-indigo-500' : 'bg-slate-200'}`}></div>
              <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${isEmployer ? 'transform translate-x-4' : ''}`}></div>
            </div>
            <span className="text-sm font-medium text-slate-700">Create Lead For Employer</span>
          </label>

          <button onClick={() => navigate('/leads')} className="text-red-400 hover:text-red-600">
            <X className="w-6 h-6" />
          </button>
        </div>
      </div>

      <div className="flex items-center space-x-1 mb-6 border-b border-slate-200 overflow-x-auto">
        {tabs.map((tab, idx) => {
          const Icon = tab.icon;
          const isActive = activeTab === idx;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                if (idx < activeTab || validateTab(activeTab)) {
                  setGlobalError('');
                  setActiveTab(idx);
                } else {
                  setGlobalError('Please fill all required fields correctly before switching tabs.');
                }
              }}
              className={`flex items-center px-5 py-3 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${isActive ? 'border-sky-600 text-sky-800' : 'border-transparent text-slate-400 hover:text-slate-600'
                }`}
            >
              <Icon className="w-4 h-4 mr-2" />
              {tab.name}
            </button>
          );
        })}
      </div>

      {activeTab > 0 && Object.values(errors).some(Boolean) && <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 text-red-600 text-sm">
        {Object.entries(errors).filter(([, message]) => message).map(([field, message]) => <p key={field}>{message}</p>)}
      </div>}
      {globalError && (
        <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm mb-4 border border-red-200">
          {globalError}
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-sky-100 p-6 md:p-8">
        {/* EMPLOYER TAB 0: Company Info */}
        {isEmployer && activeTab === 0 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label className={labelClass}>*Company Name</label>
                <input type="text" name="companyName" value={formData.companyName} onChange={handleChange} className={getInputClass('companyName')} />
                {errors.companyName && <span className="text-xs text-red-500 mt-1">{errors.companyName}</span>}
              </div>
              <div>
                <label className={labelClass}>Company Registration Number</label>
                <input type="text" name="companyRegNumber" value={formData.companyRegNumber} onChange={handleChange} className={getInputClass('companyRegNumber')} />
              </div>
              <div>
                <label className={labelClass}>Lead Source</label>
                <select name="source" value={formData.source} onChange={handleChange} className={getInputClass('source')}>
                  <option value="">Select Source</option>
                  <option value="WEBSITE">Website</option>
                  <option value="REFERRAL">Referral</option>
                  <option value="WALK_IN">Walk In</option>
                  <option value="SOCIAL">Social Media</option>
                  <option value="PAID_ADS">Paid Ads</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>Registration Date</label>
                <input type="date" name="companyRegDate" value={formData.companyRegDate} onChange={handleChange} className={getInputClass('companyRegDate')} />
              </div>
              <div>
                <label className={labelClass}>Status</label>
                <select name="companyStatus" value={formData.companyStatus} onChange={handleChange} className={getInputClass('companyStatus')}>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>*Company Email</label>
                <input type="email" name="companyEmail" value={formData.companyEmail} onChange={handleChange} className={getInputClass('companyEmail')} />
                {errors.companyEmail && <span className="text-xs text-red-500 mt-1">{errors.companyEmail}</span>}
              </div>
              <div>
                <label className={labelClass}>Company Phone</label>
                <input type="text" name="companyPhone" value={formData.companyPhone} onChange={handleChange} className={getInputClass('companyPhone')} />
              </div>
            </div>

            <div>
              <label className={labelClass}>Company Website</label>
              <input type="url" name="companyWebsite" placeholder="https://" value={formData.companyWebsite} onChange={handleChange} className={getInputClass('companyWebsite')} />
            </div>

            <div>
              <label className={labelClass}>Company Address</label>
              <textarea name="companyAddress" value={formData.companyAddress} onChange={handleChange} rows={2} className={getInputClass('companyAddress')}></textarea>
            </div>

            <div>
              <label className={labelClass}>*Tags/Label</label>
              <input type="text" required name="tags" placeholder="e.g. VIP, Urgent" value={formData.tags} onChange={handleChange} className={getInputClass('tags')} />
            </div>
          </div>
        )}

        {/* EMPLOYER TAB 1: Contact Info */}
        {isEmployer && activeTab === 1 && (
          <div className="space-y-6">
            <h3 className="text-sm font-bold text-sky-800 uppercase tracking-wide border-b pb-2">Primary Contact</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label className={labelClass}>*Name</label>
                <input type="text" name="primaryContactName" value={formData.primaryContactName} onChange={handleChange} className={getInputClass('primaryContactName')} />
                {errors.primaryContactName && <span className="text-xs text-red-500 mt-1">{errors.primaryContactName}</span>}
              </div>
              <div>
                <label className={labelClass}>Email Address</label>
                <input type="email" name="primaryContactEmail" value={formData.primaryContactEmail} onChange={handleChange} className={getInputClass('primaryContactEmail')} />
              </div>
              <div>
                <label className={labelClass}>*Phone Number</label>
                <input type="text" name="primaryContactPhone" value={formData.primaryContactPhone} onChange={handleChange} className={getInputClass('primaryContactPhone')} />
                {errors.primaryContactPhone && <span className="text-xs text-red-500 mt-1">{errors.primaryContactPhone}</span>}
              </div>
            </div>

            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide border-b pb-2 mt-6">Secondary Contact</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label className={labelClass}>Name</label>
                <input type="text" name="employerSecondaryContactName" value={formData.employerSecondaryContactName} onChange={handleChange} className={getInputClass('employerSecondaryContactName')} />
              </div>
              <div>
                <label className={labelClass}>Email Address</label>
                <input type="email" name="employerSecondaryContactEmail" value={formData.employerSecondaryContactEmail} onChange={handleChange} className={getInputClass('employerSecondaryContactEmail')} />
              </div>
              <div>
                <label className={labelClass}>Phone Number</label>
                <input type="text" name="employerSecondaryContactPhone" value={formData.employerSecondaryContactPhone} onChange={handleChange} className={getInputClass('employerSecondaryContactPhone')} />
              </div>
            </div>
          </div>
        )}

        {/* INDIVIDUAL TAB 0: Personal Info */}
        {!isEmployer && activeTab === 0 && (
          <div className="space-y-5">
            {Object.values(errors).some(Boolean) && <div role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg p-3">
              {Object.entries(errors).filter(([, message]) => message).map(([field, message]) => <p key={field}>{message}</p>)}
            </div>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>*First Name</label>
                <input type="text" required name="firstName" value={formData.firstName} onChange={handleChange} className={getInputClass('firstName')} />
                {errors.firstName && <span className="text-xs text-red-500 mt-1">{errors.firstName}</span>}
              </div>
              <div>
                <label className={labelClass}>*Last Name</label>
                <input type="text" required name="lastName" value={formData.lastName} onChange={handleChange} className={getInputClass('lastName')} />
              </div>
            </div>

            <div>
              <label className={labelClass}>*Gender</label>
              <div className="flex space-x-6 mt-2">
                {['Male', 'Female', 'Other'].map(g => (
                  <label key={g} className="flex items-center text-sm text-slate-700 cursor-pointer">
                    <input type="radio" required name="gender" value={g} checked={formData.gender === g} onChange={handleChange} className="mr-2 text-sky-600" />
                    {g}
                  </label>
                ))}
              </div>
              {errors.gender && <span className="text-xs text-red-500 mt-1 block">{errors.gender}</span>}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>*Date of Birth</label>
                <input type="date" required name="dateOfBirth" value={formData.dateOfBirth} onChange={handleChange} className={getInputClass('dateOfBirth')} />
              </div>
              <div>
                <label className={labelClass}>Lead Source</label>
                <select name="source" value={formData.source} onChange={handleChange} className={getInputClass('source')}>
                  <option value="">Select Source</option>
                  <option value="WEBSITE">Website</option>
                  <option value="REFERRAL">Referral</option>
                  <option value="WALK_IN">Walk In</option>
                  <option value="SOCIAL">Social Media</option>
                  <option value="PAID_ADS">Paid Ads</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>

            <div>
              <label className={labelClass}>*Marital Status</label>
              <select required name="maritalStatus" value={formData.maritalStatus} onChange={handleChange} className={getInputClass('maritalStatus')}>
                <option value="">Select Marital Status</option>
                <option value="Never Married">Never Married</option>
                <option value="Married">Married</option>
                <option value="Divorced">Divorced</option>
                <option value="Widowed">Widowed</option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>*Passport Number</label>
                <input type="text" required name="passportNumber" value={formData.passportNumber} onChange={handleChange} className={getInputClass('passportNumber')} />
                {errors.passportNumber && <span className="text-xs text-red-500 mt-1">{errors.passportNumber}</span>}
              </div>
              <div>
                <label className={labelClass}>Tags/Label</label>
                <input type="text" name="tags" placeholder="e.g. VIP, Urgent" value={formData.tags} onChange={handleChange} className={getInputClass('tags')} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label className={labelClass}>*Country of Passport</label>
                <select required name="countryOfPassport" value={formData.countryOfPassport} onChange={handleChange} className={getInputClass('countryOfPassport')}>
                  <option value="">Select Country</option>
                  {countriesList.map(c => (
                    <option key={c.code} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>*Passport Issue Date</label>
                <input type="date" required name="passportIssueDate" value={formData.passportIssueDate} onChange={handleChange} className={getInputClass('passportIssueDate')} />
              </div>
              <div>
                <label className={labelClass}>*Passport Expiry Date</label>
                <input type="date" required name="passportExpiryDate" value={formData.passportExpiryDate} onChange={handleChange} className={getInputClass('passportExpiryDate')} />
                {errors.passportExpiryDate && <span className="text-xs text-red-500 mt-1">{errors.passportExpiryDate}</span>}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>*Passport Issue Place</label>
                <input type="text" required name="passportIssuePlace" value={formData.passportIssuePlace} onChange={handleChange} className={getInputClass('passportIssuePlace')} />
              </div>
              <div>
                <label className={labelClass}>*Place of Birth</label>
                <input type="text" required name="placeOfBirth" value={formData.placeOfBirth} onChange={handleChange} className={getInputClass('placeOfBirth')} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>Preferred Visa</label>
                <select name="preferredVisa" value={formData.preferredVisa} onChange={handleChange} className={getInputClass('preferredVisa')}>
                  <option value="">Select Preferred Visa(s)</option>
                  <option value="Student">Student</option>
                  <option value="Visitor">Visitor</option>
                  <option value="Work Permit">Work Permit</option>
                  <option value="PR">PR</option>
                  <option value="TRA">Skills assessment</option>
                </select>
              </div>
              {(formData.preferredVisa === 'TRA' || formData.skillsAssessmentBody) && <div className="md:col-span-2 rounded-lg border border-sky-100 bg-sky-50/40 p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <label className={labelClass}>Skills assessment body</label>
                    <select name="skillsAssessmentBody" value={formData.skillsAssessmentBody} onChange={handleChange} className={getInputClass('skillsAssessmentBody')} required>
                      <option value="">Select skills assessment body</option>
                      {SKILLS_ASSESSMENT_BODIES.map(body => <option key={body} value={body}>{body}</option>)}
                    </select>
                    {errors.skillsAssessmentBody && <p className="mt-1 text-xs text-red-600">{errors.skillsAssessmentBody}</p>}
                  </div>
                  {formData.skillsAssessmentBody && <>
                  <div><label className={labelClass}>{isTraAssessmentBody(formData.skillsAssessmentBody) ? 'TRA ID' : 'Assessment ID'}</label><input type="text" name="traId" value={formData.traId} onChange={handleChange} className={getInputClass('traId')} /></div>
                  <div><label className={labelClass}>{isTraAssessmentBody(formData.skillsAssessmentBody) ? 'TRA Password' : 'Assessment Password'}</label><input type="password" name="traPassword" value={formData.traPassword} onChange={handleChange} className={getInputClass('traPassword')} autoComplete="new-password" /></div>
                  <div className="md:col-span-2 space-y-3">{(formData.traSecurityQA || []).map((row, index) => <div key={index} className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
                    <div><label className={labelClass}>Security Question</label><select value={row.custom || (row.question && !TRA_SECURITY_QUESTIONS.includes(row.question)) ? 'Other' : row.question} onChange={event => updateTraSecurityQA(index, event.target.value === 'Other' ? { question: TRA_SECURITY_QUESTIONS.includes(row.question) ? '' : row.question, custom: true } : { question: event.target.value, custom: false })} className={getInputClass(`traSecurityQA_${index}_question`)}><option value="">Select Security Question</option>{TRA_SECURITY_QUESTIONS.map(question => <option key={question} value={question}>{question}</option>)}<option value="Other">Write my own question…</option></select>{(row.custom || (row.question && !TRA_SECURITY_QUESTIONS.includes(row.question))) && <input type="text" value={row.question} onChange={event => updateTraSecurityQA(index, { question: event.target.value, custom: true })} placeholder="Type your security question" className={`${getInputClass(`traSecurityQA_${index}_custom`)} mt-2`} />}</div>
                    <div><label className={labelClass}>Security Answer</label><input type="text" value={row.answer || ''} onChange={event => updateTraSecurityQA(index, { answer: event.target.value })} className={getInputClass(`traSecurityQA_${index}_answer`)} /></div>
                    {formData.traSecurityQA.length > 1 && <button type="button" onClick={() => setFormData(current => { const rows = current.traSecurityQA.filter((_, rowIndex) => rowIndex !== index); return { ...current, traSecurityQA: rows, traSecurityQuestion: rows[0]?.question || '', traSecurityAnswer: rows[0]?.answer || '' }; })} className="mb-1 rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50" aria-label="Remove security question and answer"><X className="h-4 w-4" /></button>}
                  </div>)}<button type="button" onClick={() => setFormData(current => ({ ...current, traSecurityQA: [...(current.traSecurityQA || []), { question: '', answer: '', custom: false }] }))} className="inline-flex items-center gap-1 rounded-lg border border-sky-200 px-3 py-2 text-sm font-medium text-sky-700 hover:bg-sky-50"><Plus className="h-4 w-4" /> Add security Q&amp;A</button></div>
                  </>}
                </div>
              </div>}
              <div>
                <label className={labelClass}>Visa type you currently hold</label>
                <input type="text" name="currentVisaType" value={formData.currentVisaType} onChange={handleChange} className={getInputClass('currentVisaType')} />
              </div>
              <div>
                <label className={labelClass}>Visa Expiry Date which you currently hold</label>
                <input type="date" name="visaExpiryDate" value={formData.visaExpiryDate} onChange={handleChange} className={getInputClass('visaExpiryDate')} />
              </div>
            </div>

            <div>
              <label className={labelClass}>Which country have you moved/travelled to?</label>
              <select name="travelledCountries" value={formData.travelledCountries} onChange={handleChange} className={getInputClass('travelledCountries')}>
                <option value="">Select Country(s)</option>
                {countriesList.map(c => (
                  <option key={c.code} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Have your visa been rejected by any country previously?</label>
              <div className="flex space-x-6 mt-2">
                {['Yes', 'No', 'Not Sure'].map(v => (
                  <label key={v} className="flex items-center text-sm text-slate-700 cursor-pointer">
                    <input type="radio" name="visaRejected" value={v} checked={formData.visaRejected === v} onChange={handleChange} className="mr-2" />
                    {v}
                  </label>
                ))}
              </div>
              {formData.visaRejected === 'Yes' && <RejectedCountries
                value={formData.visaRejectedCountries}
                error={errors.visaRejectedCountries}
                onChange={countries => {
                  setFormData(prev => ({ ...prev, visaRejectedCountries: countries }));
                  setErrors(prev => ({ ...prev, visaRejectedCountries: null }));
                }}
              />}
            </div>
          </div>
        )}

        {/* INDIVIDUAL TAB 1: Contact Info */}
        {!isEmployer && activeTab === 1 && (
          <div className="">
            <div className="lg:col-span-2 space-y-8">
              {/* SECTION: Contact Numbers */}
              <div className="bg-slate-50/50 p-5 rounded-2xl border border-slate-200/60 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-200/80 pb-2.5">
                  <h4 className="text-sm font-bold text-sky-900 uppercase tracking-wider flex items-center">
                    <Phone className="w-4 h-4 mr-2 text-indigo-500" /> Contact Numbers
                  </h4>
                  <button
                    type="button"
                    onClick={addPhoneNumber}
                    className="flex items-center text-xs font-bold text-indigo-650 bg-indigo-50 hover:bg-indigo-100/85 py-1.5 px-3 rounded-lg border border-indigo-200 transition"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Number
                  </button>
                </div>
                {errors.phoneNumbers && (
                  <span className="text-xs text-red-500 block">{errors.phoneNumbers}</span>
                )}

                <div className="space-y-3">
                  {formData.phoneNumbers.map((pn, idx) => (
                    <div key={idx} className={`p-4 rounded-xl border bg-white shadow-sm flex flex-col md:flex-row gap-3 items-start md:items-center relative transition-all duration-255 ${pn.isPreferred ? 'border-indigo-400 ring-2 ring-indigo-50 bg-indigo-50/5' : 'border-slate-200 hover:border-slate-350'}`}>
                      <div className="w-full md:w-32">
                        <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Type</label>
                        <select
                          value={pn.contactType}
                          onChange={(e) => handlePhoneNumberChange(idx, 'contactType', e.target.value)}
                          className="mt-0.5 block w-full rounded-lg border border-slate-200 py-1.5 px-2.5 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white"
                        >
                          <option value="Personal">Personal</option>
                          <option value="Work">Work</option>
                          <option value="Home">Home</option>
                          <option value="Mobile">Mobile</option>
                          <option value="Office">Office</option>
                        </select>
                      </div>

                      <div className="w-24 shrink-0">
                        <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Code</label>
                        <select
                          value={pn.contactCode}
                          onChange={(e) => handlePhoneNumberChange(idx, 'contactCode', e.target.value)}
                          className="mt-0.5 block w-full rounded-lg border border-slate-200 py-1.5 px-2.5 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white"
                        >
                          {countriesList.map(c => (
                            <option key={`${c.code}-${c.dial_code}`} value={c.dial_code}>
                              {c.dial_code} ({c.name})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex-1 w-full">
                        <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Number</label>
                        <input
                          type="text"
                          value={pn.contactNumber}
                          onChange={(e) => handlePhoneNumberChange(idx, 'contactNumber', e.target.value)}
                          className={`mt-0.5 block w-full rounded-lg border py-1.5 px-3 text-xs bg-white ${errors[`phoneNumbers_${idx}_contactNumber`] ? 'border-red-500 bg-red-50/50' : 'border-slate-200 focus:ring-2 focus:ring-sky-500 focus:border-sky-500'}`}
                          placeholder="e.g. 9876543210"
                        />
                        {errors[`phoneNumbers_${idx}_contactNumber`] && (
                          <span className="text-[10px] text-red-500 mt-0.5 block">
                            {errors[`phoneNumbers_${idx}_contactNumber`]}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center space-x-3 self-end md:self-center mt-2 md:mt-4 shrink-0">
                        <label className="flex items-center space-x-1.5 cursor-pointer text-xs font-semibold text-slate-650">
                          <input
                            type="checkbox"
                            checked={pn.isPreferred}
                            onChange={(e) => handlePhoneNumberChange(idx, 'isPreferred', e.target.checked)}
                            className="rounded text-indigo-650 focus:ring-indigo-500 border-slate-300 w-3.5 h-3.5"
                          />
                          <span>Preferred</span>
                        </label>

                        {formData.phoneNumbers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removePhoneNumber(idx)}
                            className="p-1.5 text-red-400 hover:text-red-650 hover:bg-red-50 rounded-lg transition"
                            title="Delete contact number"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* SECTION: Email Addresses */}
              <div className="bg-slate-50/50 p-5 rounded-2xl border border-slate-200/60 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-200/80 pb-2.5">
                  <h4 className="text-sm font-bold text-sky-900 uppercase tracking-wider flex items-center">
                    <Users className="w-4 h-4 mr-2 text-indigo-500" /> Email Addresses
                  </h4>
                  <button
                    type="button"
                    onClick={addEmailAddress}
                    className="flex items-center text-xs font-bold text-indigo-650 bg-indigo-50 hover:bg-indigo-100/85 py-1.5 px-3 rounded-lg border border-indigo-200 transition"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Email
                  </button>
                </div>
                {errors.emailAddresses && (
                  <span className="text-xs text-red-500 block">{errors.emailAddresses}</span>
                )}

                <div className="space-y-3">
                  {formData.emailAddresses.map((em, idx) => (
                    <div key={idx} className={`p-4 rounded-xl border bg-white shadow-sm flex flex-col md:flex-row gap-3 items-start md:items-center relative transition-all duration-255 ${em.isPreferred ? 'border-indigo-400 ring-2 ring-indigo-50 bg-indigo-50/5' : 'border-slate-200 hover:border-slate-350'}`}>
                      <div className="w-full md:w-32">
                        <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Type</label>
                        <select
                          value={em.emailType}
                          onChange={(e) => handleEmailAddressChange(idx, 'emailType', e.target.value)}
                          className="mt-0.5 block w-full rounded-lg border border-slate-200 py-1.5 px-2.5 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white"
                        >
                          <option value="Personal">Personal</option>
                          <option value="Work">Work</option>
                          <option value="Office">Office</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>

                      <div className="flex-1 w-full">
                        <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Email Address</label>
                        <input
                          type="email"
                          value={em.emailAddress}
                          onChange={(e) => handleEmailAddressChange(idx, 'emailAddress', e.target.value)}
                          className={`mt-0.5 block w-full rounded-lg border py-1.5 px-3 text-xs bg-white ${errors[`emailAddresses_${idx}_emailAddress`] ? 'border-red-500 bg-red-50/50' : 'border-slate-200 focus:ring-2 focus:ring-sky-500 focus:border-sky-500'}`}
                          placeholder="e.g. name@example.com"
                        />
                        {errors[`emailAddresses_${idx}_emailAddress`] && (
                          <span className="text-[10px] text-red-500 mt-0.5 block">
                            {errors[`emailAddresses_${idx}_emailAddress`]}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center space-x-3 self-end md:self-center mt-2 md:mt-4 shrink-0">
                        <label className="flex items-center space-x-1.5 cursor-pointer text-xs font-semibold text-slate-650">
                          <input
                            type="checkbox"
                            checked={em.isPreferred}
                            onChange={(e) => handleEmailAddressChange(idx, 'isPreferred', e.target.checked)}
                            className="rounded text-indigo-650 focus:ring-indigo-500 border-slate-300 w-3.5 h-3.5"
                          />
                          <span>Preferred</span>
                        </label>

                        {formData.emailAddresses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeEmailAddress(idx)}
                            className="p-1.5 text-red-400 hover:text-red-650 hover:bg-red-50 rounded-lg transition"
                            title="Delete email address"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* SECTION: Physical Addresses */}
              <div className="bg-slate-50/50 p-5 rounded-2xl border border-slate-200/60 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-200/80 pb-2.5">
                  <h4 className="text-sm font-bold text-sky-900 uppercase tracking-wider flex items-center">
                    <Building2 className="w-4 h-4 mr-2 text-indigo-500" /> Addresses
                  </h4>
                  <button
                    type="button"
                    onClick={addAddress}
                    className="flex items-center text-xs font-bold text-indigo-650 bg-indigo-50 hover:bg-indigo-100/85 py-1.5 px-3 rounded-lg border border-indigo-200 transition"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Address
                  </button>
                </div>

                <div className="space-y-4">
                  {formData.addresses.map((addr, idx) => (
                    <div key={idx} className={`p-5 rounded-xl border bg-white shadow-sm space-y-4 relative transition-all duration-255 ${addr.isDefault ? 'border-indigo-400 ring-2 ring-indigo-50 bg-indigo-50/5' : 'border-slate-200 hover:border-slate-350'}`}>
                      <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                        <div className="flex items-center space-x-3">
                          <span className="text-xs font-black text-slate-400 uppercase tracking-wider">Address Block #{idx + 1}</span>
                          <select
                            value={addr.addressType}
                            onChange={(e) => handleAddressChange(idx, 'addressType', e.target.value)}
                            className="py-0.5 px-2 text-[10px] font-bold uppercase rounded border border-slate-200 bg-white text-slate-655 focus:ring-indigo-500"
                          >
                            <option value="Permanent">Permanent</option>
                            <option value="Current">Current</option>
                            <option value="Office">Office</option>
                            <option value="Home">Home</option>
                            <option value="Mailing">Mailing</option>
                          </select>
                        </div>
                        <div className="flex items-center space-x-3">
                          <label className="flex items-center space-x-1.5 cursor-pointer text-xs font-semibold text-slate-650">
                            <input
                              type="checkbox"
                              checked={addr.isDefault}
                              onChange={(e) => handleAddressChange(idx, 'isDefault', e.target.checked)}
                              className="rounded text-indigo-650 focus:ring-indigo-500 border-slate-300 w-3.5 h-3.5"
                            />
                            <span>Default Billing</span>
                          </label>

                          {formData.addresses.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeAddress(idx)}
                              className="p-1 text-red-400 hover:text-red-650 hover:bg-red-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {/* Country Selector */}
                          <div>
                            <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Country</label>
                            <select
                              value={addr.country}
                              onChange={(e) => handleAddressChange(idx, 'country', e.target.value)}
                              className={`mt-0.5 block w-full rounded-lg border py-1.5 px-2.5 text-xs bg-white ${errors[`addresses_${idx}_country`] ? 'border-red-500 bg-red-50/50' : 'border-slate-200 focus:ring-2 focus:ring-sky-500 focus:border-sky-500'}`}
                            >
                              <option value="">Select Country</option>
                              {countriesList.map(c => (
                                <option key={c.code} value={c.name}>{c.name}</option>
                              ))}
                            </select>
                            {errors[`addresses_${idx}_country`] && (
                              <span className="text-[10px] text-red-500 mt-0.5 block">{errors[`addresses_${idx}_country`]}</span>
                            )}
                          </div>

                          {/* State Selector */}
                          <div>
                            <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">State</label>
                            <AddressAutocomplete
                              id={`address-state-${idx}`}
                              ariaLabel="State"
                              value={addr.state}
                              options={addressStates[idx] || []}
                              loading={loadingStates[idx]}
                              onChange={value => handleAddressChange(idx, 'state', value)}
                              onBlur={value => loadCitiesForAddressState(idx, value)}
                              placeholder={loadingStates[idx] ? 'Loading states…' : 'Select or type state'}
                              className={getInputClass('addresses_' + idx + '_state')}
                            />
                            {errors[`addresses_${idx}_state`] && (
                              <span className="text-[10px] text-red-500 mt-0.5 block">{errors[`addresses_${idx}_state`]}</span>
                            )}
                          </div>

                          {/* City/Suburb Selector */}
                          <div>
                            <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">City</label>
                            <AddressAutocomplete
                              id={`address-city-${idx}`}
                              ariaLabel="City"
                              value={addr.city}
                              options={addressCities[idx] || []}
                              loading={loadingCities[idx]}
                              onChange={value => handleAddressChange(idx, 'city', value)}
                              placeholder={loadingCities[idx] ? 'Loading cities…' : 'Select or type city'}
                              className={getInputClass('addresses_' + idx + '_city')}
                            />
                            {errors[`addresses_${idx}_city`] && (
                              <span className="text-[10px] text-red-500 mt-0.5 block">{errors[`addresses_${idx}_city`]}</span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {/* Area / Address Line 1 */}
                          <div className="md:col-span-2">
                            <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Area / Street Address</label>
                            <input
                              type="text"
                              placeholder="Area / Street Address"
                              value={addr.addressLine1}
                              onChange={(e) => handleAddressChange(idx, 'addressLine1', e.target.value)}
                              className={`mt-0.5 block w-full rounded-lg border py-1.5 px-3 text-xs bg-white ${errors[`addresses_${idx}_addressLine1`] ? 'border-red-500 bg-red-50/50' : 'border-slate-200 focus:ring-2 focus:ring-sky-500 focus:border-sky-500'}`}
                            />
                            {errors[`addresses_${idx}_addressLine1`] && (
                              <span className="text-[10px] text-red-500 mt-0.5 block">{errors[`addresses_${idx}_addressLine1`]}</span>
                            )}
                          </div>

                          {/* Zipcode/Pincode */}
                          <div>
                            <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Zipcode/Pincode</label>
                            <input
                              type="text"
                              placeholder="Zipcode/Pincode"
                              value={addr.zipcode}
                              onChange={(e) => handleAddressChange(idx, 'zipcode', e.target.value)}
                              className="mt-0.5 block w-full rounded-lg border border-slate-200 py-1.5 px-3 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white"
                            />
                          </div>
                        </div>

                        {/* Optional Address Line 2 */}
                        <div>
                          <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">*Address Line 2</label>
                          <input
                            type="text"
                            placeholder="Apartment, suite, unit, building, floor, etc."
                            value={addr.addressLine2}
                            onChange={(e) => handleAddressChange(idx, 'addressLine2', e.target.value)}
                            className="mt-0.5 block w-full rounded-lg border border-slate-200 py-1.5 px-3 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* SECTION: Social Links */}
              <div className="bg-slate-50/50 p-5 rounded-2xl border border-slate-200/60 space-y-4">
                <h4 className="text-sm font-bold text-sky-900 uppercase tracking-wider">Social Media Links</h4>
                <div className="space-y-3">
                  <input type="text" name="facebookLink" placeholder="Facebook Link" value={formData.facebookLink} onChange={handleChange} className="block w-full rounded-lg border border-slate-200 py-2 px-3 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white" />
                  <input type="text" name="twitterLink" placeholder="Twitter Link" value={formData.twitterLink} onChange={handleChange} className="block w-full rounded-lg border border-slate-200 py-2 px-3 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white" />
                  <input type="text" name="instagramLink" placeholder="Instagram Link" value={formData.instagramLink} onChange={handleChange} className="block w-full rounded-lg border border-slate-200 py-2 px-3 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white" />
                  <input type="text" name="youtubeLink" placeholder="Youtube Link" value={formData.youtubeLink} onChange={handleChange} className="block w-full rounded-lg border border-slate-200 py-2 px-3 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white" />
                  <input type="text" name="linkedinLink" placeholder="LinkedIn Link" value={formData.linkedinLink} onChange={handleChange} className="block w-full rounded-lg border border-slate-200 py-2 px-3 text-xs focus:ring-2 focus:ring-sky-500 focus:border-sky-500 bg-white" />
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Address Preview Panel */}
            {/* <div className="lg:col-span-1">
              {(() => {
                const activeAddress = formData.addresses.find(a => a.isDefault) || formData.addresses[0];
                return activeAddress ? (
                  <div className="bg-gradient-to-br from-indigo-900 to-indigo-950 text-white rounded-2xl p-6 shadow-xl sticky top-6 border border-indigo-800">
                    <div className="flex items-center justify-between mb-4 border-b border-indigo-800 pb-3">
                      <h4 className="text-xs font-extrabold uppercase tracking-widest text-indigo-300 font-mono">Invoice Mailing Label</h4>
                      <span className="text-[10px] bg-indigo-500/30 text-indigo-300 font-bold px-2 py-0.5 rounded-full border border-indigo-500/20 uppercase">
                        {activeAddress.addressType || 'Permanent'}
                      </span>
                    </div>
                    
                    <div className="space-y-3 font-sans">
                      <div className="border-l-4 border-emerald-400 pl-3 py-1 space-y-1">
                        <p className="font-semibold text-sm tracking-wide text-white">
                          {formData.firstName || formData.lastName ? `${formData.firstName} ${formData.lastName}`.trim().toUpperCase() : 'APPLICANT NAME'}
                        </p>
                        <p className="text-xs text-indigo-100/90 leading-relaxed font-mono">
                          {activeAddress.addressLine1 || <span className="text-indigo-400 italic text-[11px]">No Address Line 1</span>}
                        </p>
                        {activeAddress.addressLine2 && (
                          <p className="text-xs text-indigo-100/90 leading-relaxed font-mono">{activeAddress.addressLine2}</p>
                        )}
                        <p className="text-xs text-indigo-100/90 leading-relaxed font-mono">
                          {[activeAddress.city, activeAddress.state, activeAddress.zipcode].filter(Boolean).join(', ') || <span className="text-indigo-400 italic text-[11px]">City, State, Zipcode</span>}
                        </p>
                        <p className="text-xs font-bold text-emerald-300 uppercase tracking-wider pt-1 font-mono">
                          {activeAddress.country || <span className="text-indigo-400 italic text-[11px]">Country</span>}
                        </p>
                      </div>

                      <div className="bg-indigo-950/70 border border-indigo-850/60 rounded-xl p-3.5 mt-4 space-y-2">
                        <div className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider font-mono">Contact Info Summary</div>
                        <div className="text-xs space-y-1.5 text-indigo-200">
                          {formData.phoneNumbers.map((pn, i) => (
                            <div key={i} className={`flex justify-between items-center text-[11px] ${pn.isPreferred ? 'text-white font-semibold font-sans' : 'text-indigo-200/70'}`}>
                              <span>{pn.contactType} ({pn.contactCode}):</span>
                              <span>{pn.contactNumber || '—'} {pn.isPreferred && '⭐'}</span>
                            </div>
                          ))}
                          <hr className="border-indigo-900 my-1.5" />
                          {formData.emailAddresses.map((em, i) => (
                            <div key={i} className={`flex justify-between items-center text-[11px] ${em.isPreferred ? 'text-white font-semibold font-sans' : 'text-indigo-200/70'}`}>
                              <span>{em.emailType}:</span>
                              <span className="truncate max-w-44">{em.emailAddress || '—'} {em.isPreferred && '⭐'}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      
                      <div className="pt-2 text-[10px] text-indigo-300/60 leading-relaxed italic border-t border-indigo-900">
                        * This layout displays how details will align on invoice headers and billing documents.
                      </div>
                    </div>
                  </div>
                ) : null;
              })()}
            </div> */}
          </div>
        )}

        {/* COMMON TAB 2: Service Info */}
        {activeTab === 2 && (
          <div className="space-y-6">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mb-6">
              <label className={labelClass}>*Branch</label>
              <select name="branchId" value={formData.branchId} onChange={handleChange} className={getInputClass('branchId')}>
                <option value="" disabled>Select a branch</option>
                {branches.map(b => (
                  <option key={b._id} value={b._id}>{b.name}</option>
                ))}
              </select>
              {errors.branchId && <span className="text-xs text-red-500 mt-1">{errors.branchId}</span>}
            </div>

            {formData.services.map((srv, idx) => (
              <div key={idx} className="relative bg-white border border-slate-200 rounded-xl p-5 mb-4 shadow-sm">
                <div className="absolute top-4 right-4 flex space-x-2">
                  {formData.services.length > 1 && (
                    <button type="button" onClick={() => removeService(idx)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  {idx === formData.services.length - 1 && (
                    <button type="button" onClick={addService} className="p-1.5 text-white bg-indigo-500 hover:bg-indigo-600 rounded-lg flex items-center shadow-sm">
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="pr-16 space-y-4">
                  <div>
                    <label className={labelClass}>*Service Type</label>
                    <select value={srv.serviceType || ''} onChange={(e) => handleServiceChange(idx, 'serviceType', e.target.value)} className={getInputClass(`service_${idx}_serviceType`)}>
                      <option value="">Select Service Type</option>
                      <option value="Student Visa">Student Visa</option>
                      <option value="Visitor Visa">Visitor Visa</option>
                      <option value="PR Visa">PR Visa</option>
                      <option value="Work Permit">Work Permit</option>
                      <option value="TRA">Skills assessment</option>
                      <option value="English Exams">English Exams</option>
                      <option value="Admission">Admission</option>
                      <option value="Other">Other</option>
                    </select>
                    {errors[`service_${idx}_serviceType`] && <span className="mt-1 text-xs text-red-500">{errors[`service_${idx}_serviceType`]}</span>}
                  </div>
                  <div>
                    <label className={labelClass}>{srv.serviceType === 'TRA' ? '*Skills assessment body' : '*Service'}</label>
                    {srv.serviceType === 'TRA' ? (
                      <div className="space-y-3">
                        <select value={srv.skillsAssessmentBody || ''} onChange={e => handleServiceChange(idx, 'skillsAssessmentBody', e.target.value)} className={getInputClass(`service_${idx}_skillsAssessmentBody`)}>
                          <option value="">Select skills assessment body</option>
                          {SKILLS_ASSESSMENT_BODIES.map(body => <option key={body} value={body}>{body}</option>)}
                        </select>
                        {srv.skillsAssessmentBody && !isTraAssessmentBody(srv.skillsAssessmentBody) && <label className={labelClass}>*Country
                          <select value={srv.productLine || ''} onChange={e => handleServiceChange(idx, 'productLine', e.target.value)} className={getInputClass(`service_${idx}_productLine`)}>
                            <option value="">Select Country</option>
                            {serviceCountryOptions(countriesList).map(country => <option key={country.code} value={countryProductLine(country)}>{country.name}</option>)}
                          </select>
                          {errors[`service_${idx}_productLine`] && <span className="mt-1 block text-xs text-red-500">{errors[`service_${idx}_productLine`]}</span>}
                        </label>}
                      </div>
                    ) : srv.serviceType === 'English Exams' ? (
                      <div className="space-y-3">
                        <select value={srv.englishExam || ''} onChange={e => handleServiceChange(idx, 'englishExam', e.target.value)} className={getInputClass(`service_${idx}_englishExam`)}>
                          <option value="">Select English Exam</option>
                          {ENGLISH_EXAMS.map(exam => <option key={exam} value={exam}>{exam}</option>)}
                        </select>
                        <select value={srv.englishExamCountry || ''} onChange={e => handleServiceChange(idx, 'englishExamCountry', e.target.value)} className={getInputClass(`service_${idx}_englishExamCountry`)}>
                          <option value="">Select Country</option>
                          {serviceCountryOptions(countriesList).map(country => <option key={country.code} value={country.name}>{country.name}</option>)}
                        </select>
                      </div>
                    ) : srv.serviceType === 'Admission' ? (
                      <div className="space-y-3">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-600">*Admission Course Level</label>
                          <select value={srv.admissionCourse || ''} onChange={e => handleServiceChange(idx, 'admissionCourse', e.target.value)} className={getInputClass(`service_${idx}_admissionCourse`)}>
                            <option value="">Select Admission Course Level</option>
                            {ADMISSION_COURSE_LEVELS.map(level => <option key={level} value={level}>{level}</option>)}
                          </select>
                          {errors[`service_${idx}_admissionCourse`] && <span className="mt-1 block text-xs text-red-500">{errors[`service_${idx}_admissionCourse`]}</span>}
                        </div>
                        {getAdmissionSubCourses(srv.admissionCourse).length > 0 && <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-600">*Sub-course</label>
                          <select value={srv.admissionSubCourse || ''} onChange={e => handleServiceChange(idx, 'admissionSubCourse', e.target.value)} className={getInputClass(`service_${idx}_admissionSubCourse`)}>
                            <option value="">Select Sub-course</option>
                            {getAdmissionSubCourses(srv.admissionCourse).map(course => <option key={course} value={course}>{course}</option>)}
                          </select>
                          {errors[`service_${idx}_admissionSubCourse`] && <span className="mt-1 block text-xs text-red-500">{errors[`service_${idx}_admissionSubCourse`]}</span>}
                        </div>}
                        <select value={srv.admissionCountry || ''} onChange={e => handleServiceChange(idx, 'admissionCountry', e.target.value)} className={getInputClass(`service_${idx}_admissionCountry`)}>
                          <option value="">Select Country</option>
                          {serviceCountryOptions(countriesList).map(country => <option key={country.code} value={country.name}>{country.name}</option>)}
                        </select>
                      </div>
                    ) : srv.serviceType === 'Other' ? (
                      <input type="text" value={srv.customServiceName || ''} placeholder="Enter service name" onChange={e => handleServiceChange(idx, 'customServiceName', e.target.value)} className={getInputClass(`service_${idx}_customServiceName`)} />
                    ) : (
                      <select value={srv.productLine || ''} onChange={e => handleServiceChange(idx, 'productLine', e.target.value)} className={getInputClass(`service_${idx}_productLine`)} disabled={!srv.serviceType}>
                        <option value="">{srv.serviceType ? 'Select Service' : 'Select service type first'}</option>
                        {serviceCountryOptions(countriesList).map(country => <option key={country.code} value={countryProductLine(country)}>{srv.serviceType ? `${srv.serviceType} - (${country.name})` : country.name}</option>)}
                      </select>
                    )}
                    {srv.serviceType === 'Work Permit' && srv.productLine && <label className="mt-3 block text-xs font-semibold text-slate-600">
                      Work Permit Type
                      <input type="text" value={srv.workPermitType || ''} onChange={e => handleServiceChange(idx, 'workPermitType', e.target.value)} placeholder="Enter work permit type" className={getInputClass(`service_${idx}_workPermitType`)} />
                    </label>}
                    {['skillsAssessmentBody', 'englishExam', 'englishExamCountry', 'admissionCourse', 'admissionSubCourse', 'admissionCountry', 'productLine', 'customServiceName'].map(field => errors[`service_${idx}_${field}`] && (
                      <p key={field} className="mt-1 text-xs text-red-500">{errors[`service_${idx}_${field}`]}</p>
                    ))}
                  </div>
                  <div>
                    <label className={labelClass}>*Assign To</label>
                    <select value={srv.assignTo} onChange={(e) => handleServiceChange(idx, 'assignTo', e.target.value)} className={getInputClass(`service_${idx}_assignTo`)}>
                      <option value="">Select User</option>
                      {usersList.map(u => (
                        <option key={u._id} value={u._id}>{userDisplayName(u)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>*Status</label>
                    <select value={srv.leadStatus} onChange={(e) => handleServiceChange(idx, 'leadStatus', e.target.value)} className={getInputClass(`service_${idx}_leadStatus`)}>
                      <option value="">Select Status</option>
                      <option value="NEW">New</option>
                      <option value="CONTACTED">Contacted</option>
                      <option value="QUALIFIED">Qualified</option>
                      <option value="ON_HOLD">On Hold</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>*Lead Quality</label>
                    <select value={srv.leadQuality} onChange={(e) => handleServiceChange(idx, 'leadQuality', e.target.value)} className={getInputClass(`service_${idx}_leadQuality`)}>
                      <option value="">Select Quality</option>
                      <option value="1">1</option>
                      <option value="2">2</option>
                      <option value="3">3</option>
                      <option value="Hot">Hot</option>
                      <option value="Warm">Warm</option>
                      <option value="Cold">Cold</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Comments / Notes</label>
                    <textarea value={srv.comments} onChange={(e) => handleServiceChange(idx, 'comments', e.target.value)} rows={3} className={getInputClass(`service_${idx}_comments`)}></textarea>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* INDIVIDUAL TAB 3: Secondary Applicant */}
        {!isEmployer && activeTab === 3 && (
          <div className="space-y-6">
            <div className="flex justify-between items-center border-b pb-3 mb-4 border-slate-200">
              <h3 className="text-sm font-bold text-sky-900 uppercase tracking-wide">Secondary Applicants / Dependents</h3>
              <button
                type="button"
                onClick={addSecondaryApplicant}
                className="flex items-center text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 py-2 px-4 rounded-lg shadow transition-all duration-150"
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add Secondary Applicant
              </button>
            </div>

            {formData.secondaryApplicants.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50 flex flex-col items-center justify-center space-y-2">
                <Users className="w-8 h-8 text-slate-300" />
                <div>
                  <p className="font-semibold text-slate-500">No secondary applicants added yet.</p>
                  <p className="text-xs text-slate-400 mt-0.5">Click the button above to add family members or dependents.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {formData.secondaryApplicants.map((applicant, idx) => (
                  <div key={idx} className="relative bg-slate-50/40 border border-slate-200 rounded-2xl p-6 shadow-sm hover:border-slate-300 transition-all">
                    <div className="absolute top-5 right-5">
                      <button
                        type="button"
                        onClick={() => removeSecondaryApplicant(idx)}
                        className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg border border-slate-200 bg-white shadow-sm transition-all"
                        title="Remove applicant"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <h4 className="text-xs font-black text-slate-400 uppercase tracking-wider mb-5 flex items-center">
                      <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-650 flex items-center justify-center mr-2 text-[10px] font-bold">
                        {idx + 1}
                      </span>
                      Applicant #{idx + 1} {applicant.secondaryRelationship ? `(${applicant.secondaryRelationship})` : ''}
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div className="md:col-span-2">
                        <label className={labelClass}>Relationship</label>
                        <select
                          value={applicant.secondaryRelationship}
                          onChange={(e) => handleSecondaryApplicantChange(idx, 'secondaryRelationship', e.target.value)}
                          className={getInputClass(`secondary_${idx}_secondaryRelationship`)}
                        >
                          <option value="">Select Relationship</option>
                          <option value="Spouse">Spouse</option>
                          <option value="Child">Child</option>
                          <option value="Parent">Parent</option>
                          <option value="Sibling">Sibling</option>
                          <option value="De facto">De facto</option>
                        </select>
                      </div>

                      <div>
                        <label className={labelClass}>*First Name</label>
                        <input
                          type="text"
                          value={applicant.secondaryFirstName}
                          onChange={(e) => handleSecondaryApplicantChange(idx, 'secondaryFirstName', e.target.value)}
                          className={getInputClass(`secondary_${idx}_secondaryFirstName`)}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Last Name</label>
                        <input
                          type="text"
                          value={applicant.secondaryLastName}
                          onChange={(e) => handleSecondaryApplicantChange(idx, 'secondaryLastName', e.target.value)}
                          className={getInputClass(`secondary_${idx}_secondaryLastName`)}
                        />
                      </div>

                      <div>
                        <label className={labelClass}>Date of Birth</label>
                        <input
                          type="date"
                          value={applicant.secondaryDob}
                          onChange={(e) => handleSecondaryApplicantChange(idx, 'secondaryDob', e.target.value)}
                          className={getInputClass(`secondary_${idx}_secondaryDob`)}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Passport Number</label>
                        <input
                          type="text"
                          value={applicant.secondaryPassport}
                          onChange={(e) => handleSecondaryApplicantChange(idx, 'secondaryPassport', e.target.value)}
                          className={getInputClass(`secondary_${idx}_secondaryPassport`)}
                        />
                      </div>

                      <div className="md:col-span-2 flex gap-3">
                        <div className="w-24 shrink-0">
                          <label className={labelClass}>Code</label>
                          <select
                            value={applicant.secondaryContactCode}
                            onChange={(e) => handleSecondaryApplicantChange(idx, 'secondaryContactCode', e.target.value)}
                            className={getInputClass(`secondary_${idx}_secondaryContactCode`)}
                          >
                            {countriesList.map(c => (
                              <option key={`${c.code}-${c.dial_code}`} value={c.dial_code}>
                                {c.dial_code} ({c.name})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex-1">
                          <label className={labelClass}>Contact Number</label>
                          <input
                            type="text"
                            value={applicant.secondaryContactNumber}
                            onChange={(e) => handleSecondaryApplicantChange(idx, 'secondaryContactNumber', e.target.value)}
                            className={getInputClass(`secondary_${idx}_secondaryContactNumber`)}
                          />
                          {errors[`secondary_${idx}_secondaryContactNumber`] && (
                            <span className="text-xs text-red-500 mt-1 block">
                              {errors[`secondary_${idx}_secondaryContactNumber`]}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="md:col-span-2">
                        <label className={labelClass}>Email Address</label>
                        <input
                          type="email"
                          value={applicant.secondaryEmail}
                          onChange={(e) => handleSecondaryApplicantChange(idx, 'secondaryEmail', e.target.value)}
                          className={getInputClass(`secondary_${idx}_secondaryEmail`)}
                        />
                        {errors[`secondary_${idx}_secondaryEmail`] && (
                          <span className="text-xs text-red-500 mt-1 block">
                            {errors[`secondary_${idx}_secondaryEmail`]}
                          </span>
                        )}
                      </div>

                      <div className="md:col-span-2">
                        <label className={labelClass}>Residential Address</label>
                        <textarea
                          value={applicant.secondaryAddress}
                          onChange={(e) => handleSecondaryApplicantChange(idx, 'secondaryAddress', e.target.value)}
                          rows={2}
                          className={getInputClass(`secondary_${idx}_secondaryAddress`)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* FINAL TAB: Client Agreement */}
        {tabs[activeTab]?.name === 'Client Agreement' && (
          <div className="mx-auto max-w-2xl space-y-5 py-4">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-bold text-sky-900"><FileText className="h-5 w-5" /> Client Agreement</h3>
              <p className="mt-1 text-sm text-slate-500">Client details are filled into the supplied agreement PDF when you save the lead.</p>
            </div>
            <button type="button" onClick={() => previewAgreement('client')} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white">Preview filled agreement</button>
            <button type="button" onClick={() => downloadAgreement('client')} className="ml-3 rounded-lg border border-sky-700 px-4 py-2 text-sm font-semibold text-sky-700">Download PDF</button>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-sky-200 bg-sky-50/40 px-6 py-10 text-center transition-colors hover:border-sky-400 hover:bg-sky-50">
              <Upload className="mb-3 h-9 w-9 text-sky-600" />
              <span className="text-sm font-bold text-slate-700">{clientAgreement ? clientAgreement.name : 'Choose Client Agreement PDF'}</span>
              <span className="mt-1 text-xs text-slate-500">PDF only · Maximum file size 10 MB</span>
              <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={handleAgreementChange} />
            </label>
            {clientAgreement && (
              <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                <span className="truncate pr-3">Selected: {clientAgreement.name}</span>
                <button type="button" onClick={() => setClientAgreement(null)} className="font-bold text-emerald-700 hover:text-emerald-900">Remove</button>
              </div>
            )}
          </div>
        )}
        {tabs[activeTab]?.name === 'Payment Agreement' && (
          <div className="mx-auto max-w-2xl space-y-5 py-4">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-bold text-sky-900"><FileText className="h-5 w-5" /> Payment Agreement</h3>
              <p className="mt-1 text-sm text-slate-500">Client details and payment terms are filled into the supplied PDF.</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                ['paymentCurrency', 'Agreed payment currency (e.g. INR, CAD)'],
                ['tokenAmount', 'Token amount'],
                ['tokenDueDate', 'Token due date'],
                ['visaGrantAmount', 'After visa grant amount'],
                ['visaGrantDueDate', 'After visa grant due date'],
                ['remainingAmount', 'Remaining balance'],
                ['remainingDueDate', 'Remaining balance due date'],
              ].map(([key, label]) => (
                <label key={key} className="block text-sm font-medium text-slate-700">
                  {label}
                  <input type={key.endsWith('Date') ? 'date' : key.endsWith('Amount') ? 'number' : 'text'} min={key.endsWith('Amount') ? '0' : undefined}
                    value={paymentDetails[key]} onChange={e => setPaymentDetails(prev => ({ ...prev, [key]: e.target.value }))}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              ))}
            </div>
            <button type="button" onClick={() => previewAgreement('payment')} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white">Preview filled agreement</button>
            <button type="button" onClick={() => downloadAgreement('payment')} className="ml-3 rounded-lg border border-sky-700 px-4 py-2 text-sm font-semibold text-sky-700">Download PDF</button>
          </div>
        )}
      </div>

      {(tabs[activeTab]?.name === 'Documents' || (searchParams.get('documents') === '1' && activeTab === 0)) && <div className="mt-5">{documentPicker}</div>}

      <div className="flex items-center mt-6 space-x-3">
        {activeTab > 0 && (
          <button type="button" onClick={() => { setGlobalError(''); setActiveTab(activeTab - 1); }} className="px-5 py-2.5 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium text-sm">
            Previous
          </button>
        )}
        {activeTab < tabs.length - 1 && (
          <button type="button" onClick={validateAndNext} className="px-5 py-2.5 bg-sky-700 text-white rounded-lg hover:bg-sky-800 font-medium text-sm">
            Save & Next
          </button>
        )}
        <button type="button" onClick={handleSave} disabled={loading} className="px-5 py-2.5 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium text-sm disabled:opacity-50">
          {loading ? 'Saving...' : 'Save'}
        </button>
        <button type="button" onClick={() => navigate('/leads')} className="px-5 py-2.5 border border-red-300 rounded-lg text-red-600 hover:bg-red-50 font-medium text-sm">
          Cancel
        </button>
      </div>
    </div>
  );
}
