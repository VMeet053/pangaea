import { isTraAssessmentBody } from './traOptions';

const getServiceDisplayName = product => {
  const mapping = {
    CANADA: 'Student Visa - (Canada)',
    USA: 'Student Visa - (USA)',
    UK: 'Student Visa - (UK)',
    EUROPE: 'Student Visa - (Europe)',
    AUSTRALIA: 'Student Visa - (Australia)',
    OTHER: 'Other Visa Service',
  };
  return mapping[product] || product || 'N/A';
};

const getCountryName = productLine => {
  const serviceName = getServiceDisplayName(productLine);
  if (serviceName.startsWith('Student Visa - (')) return serviceName.slice('Student Visa - ('.length, -1);
  return String(productLine || '').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
};

const formatServiceLabel = (service, fallback = {}) => {
  const serviceType = String(service.serviceType || fallback.serviceType || fallback.preferredVisa || '').trim();
  const normalizedType = ({ STUDENT: 'Student Visa', VISITOR: 'Visitor Visa', PR: 'PR Visa' })[serviceType.toUpperCase()] || serviceType;
  const productLine = service.productLine || fallback.productLine || '';
  const assessmentBody = service.skillsAssessmentBody || service.assessmentBody || service.mainAssessment
    || fallback.skillsAssessmentBody || fallback.assessmentBody || fallback.mainAssessment || '';
  const normalizedServiceType = normalizedType.toLowerCase().replace(/[^a-z]/g, '');
  const isSkillAssessmentType = normalizedServiceType.includes('skillassessment') || normalizedServiceType.includes('skillsassessment');
  const isAssessmentService = normalizedServiceType === 'tra'
    || isSkillAssessmentType
    || (!normalizedServiceType && Boolean(assessmentBody));

  if (isAssessmentService) {
    return normalizedServiceType === 'tra' ? 'TRA' : 'Skills assessment';
  }
  if (normalizedType === 'English Exams') {
    const exam = service.englishExam || fallback.englishExam || productLine;
    const country = service.englishExamCountry || fallback.englishExamCountry;
    return `English Exams${exam ? ` - ${exam}` : ''}${country ? ` (${country})` : ''}`;
  }
  if (normalizedType === 'Admission') return 'Admission';
  if (normalizedType === 'Work Permit') {
    const permitType = service.workPermitType || fallback.workPermitType;
    return `${normalizedType}${productLine ? ` - (${getCountryName(productLine)})` : ''}${permitType ? ` · ${permitType}` : ''}`;
  }
  if (normalizedType === 'Other') return service.customServiceName || fallback.customServiceName || (productLine && productLine !== 'OTHER' ? productLine : 'Other');
  if (normalizedType && productLine) return `${normalizedType} - (${getCountryName(productLine)})`;
  if (productLine === 'OTHER') return service.customServiceName || fallback.customServiceName || getServiceDisplayName(productLine);
  if (normalizedType) return normalizedType;
  return getServiceDisplayName(productLine);
};

const isTraServiceType = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').startsWith('tra');

export const isTraLead = lead => isTraAssessmentBody(lead?.skillsAssessmentBody || lead?.assessmentBody || lead?.mainAssessment)
  || isTraServiceType(lead?.serviceType) || isTraServiceType(lead?.preferredVisa)
  || (Array.isArray(lead?.services) ? lead.services : []).some(service => typeof service === 'string'
    ? isTraServiceType(service)
    : typeof service === 'object' && (isTraServiceType(service?.serviceType) || isTraServiceType(service?.preferredVisa)
      || isTraAssessmentBody(service?.skillsAssessmentBody || service?.assessmentBody || service?.mainAssessment)));

export const getLeadServiceLabel = lead => {
  const services = Array.isArray(lead?.services) ? lead.services.filter(service => service && typeof service === 'object') : [];
  const labels = services.map((service, index) => formatServiceLabel(service, index === 0 ? lead : {})).filter(Boolean);
  if (!labels.length) {
    if (isTraLead(lead)) return formatServiceLabel({ serviceType: 'TRA' }, lead);
    if (!lead?.serviceType && !lead?.preferredVisa && !lead?.productLine && !lead?.skillsAssessmentBody && !lead?.assessmentBody && !lead?.mainAssessment) return 'No service added';
    return formatServiceLabel(lead, lead);
  }
  const uniqueLabels = [...new Set(labels)];
  return uniqueLabels.join(' + ');
};
