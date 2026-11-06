export const TRA_SECURITY_QUESTIONS = [
  "What is your mother's maiden name?",
  'What was the name of your first pet?',
  'What city were you born in?',
  'What was the name of your first school?',
  'What is your favorite food?',
];

export const SKILLS_ASSESSMENT_BODIES = [
  'ACS – Australian Computer Society',
  'ACS – Data Scientist',
  'Engineers Australia',
  'VETASSESS',
  'VETASSESS – Non-Trades',
  'TRA – Trades Recognition Australia',
  'TRA – Trades',
  'CA ANZ – Chartered Accountants Australia and New Zealand',
  'CPA Australia',
  'IPA – Institute of Public Accountants',
  'IML – Institute of Managers and Leaders',
  'AACA – Architects Accreditation Council of Australia',
  'AIQS – Australian Institute of Quantity Surveyors',
  'ISNSW – Institution of Surveyors NSW',
  'ANMAC – Australian Nursing & Midwifery Accreditation Council',
  'MedBA – Medical Board of Australia',
  'ADC – Australian Dental Council',
  'APharmC – Australian Pharmacy Council',
  'APC – Australian Physiotherapy Council',
  'AIMS – Australian Institute of Medical Scientists',
  'APS – Australian Psychological Society',
  'OTC – Occupational Therapy Council of Australia',
  'OCANZ – Optometry Council of Australia and New Zealand',
  'PodBA – Podiatry Board of Australia',
  'SPA – Speech Pathology Australia',
  'ASMIRT – Australian Society of Medical Imaging and Radiation Therapy',
  'ANZSNM – Australian and New Zealand Society of Nuclear Medicine',
  'ACPSEM – Australasian College of Physical Scientists and Engineers in Medicine',
  'CCEA – Council on Chiropractic Education Australasia',
  'CMBA – Chinese Medicine Board of Australia',
  'AOAC – Australasian Osteopathic Accreditation Council',
  'AOPA – Australian Orthotic Prosthetic Association',
  'DAA – Dietitians Australia',
  "ACECQA – Australian Children's Education and Care Quality Authority",
  'AASW – Australian Association of Social Workers',
  'Community Work Australia',
  'CASA – Civil Aviation Safety Authority',
  'AMSA – Australian Maritime Safety Authority',
  'AVBC – Australasian Veterinary Boards Council',
  'NAATI – National Accreditation Authority for Translators and Interpreters',
];

export const TRA_ASSESSMENT_BODIES = [
  'TRA - Trades Recognition Australia',
  'TRA - Trades',
];

export const isTraAssessmentBody = value => {
  const normalized = String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return TRA_ASSESSMENT_BODIES.some(body => body.toLowerCase().replace(/[^a-z0-9]/g, '') === normalized);
};

export const getAssessmentServiceType = body => isTraAssessmentBody(body) ? 'TRA' : 'Skill Assessment';
