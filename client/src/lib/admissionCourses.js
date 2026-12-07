import { COURSE_CATALOG } from '../data/courseCatalog';

const LEGACY_ADMISSION_LEVELS = [
  'Doctoral Degree (PhD)',
  'Master’s Degree (Research)',
  "Master's Degree",
  'Bachelor’s Degree',
  'Diploma Degree',
  'Trade Course',
  'ELICOS Course',
  'Professional Year',
];

const LEGACY_LEVEL_GROUPS = {
  'Doctoral Degree (PhD)': 'Doctoral Degree',
  'Master’s Degree (Research)': 'Masters Degree (Research)',
  "Master's Degree (Research)": 'Masters Degree (Research)',
  "Master's Degree": 'Masters Degree (Coursework)',
  'Bachelor’s Degree': 'Bachelor Degree',
  "Bachelor's Degree": 'Bachelor Degree',
  'Diploma Degree': 'Diploma',
};

export const ADMISSION_COURSE_LEVELS = [...new Set([
  ...COURSE_CATALOG.map(({ label }) => label),
  ...LEGACY_ADMISSION_LEVELS,
])];

export function getAdmissionSubCourses(level) {
  const group = LEGACY_LEVEL_GROUPS[level] || level;
  return COURSE_CATALOG.find(section => section.label === group)?.courses || [];
}

export function requiresAdmissionSubCourse(level) {
  return getAdmissionSubCourses(level).length > 0;
}

export function isAdmissionCourseValue(value) {
  const course = String(value || '').trim();
  return ADMISSION_COURSE_LEVELS.includes(course)
    || LEGACY_ADMISSION_LEVELS.includes(course)
    || COURSE_CATALOG.some(section => section.courses.includes(course));
}
