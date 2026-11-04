export const campusLocation = branch => typeof branch === 'string'
  ? { campus: branch.trim(), city: '' }
  : { campus: String(branch?.campus || branch?.name || '').trim(), city: String(branch?.city || '').trim() };

const collegeBranches = college => (college?.branches || [])
  .map(campusLocation)
  .filter(location => location.campus && location.campus.toLocaleLowerCase() !== String(college?.collegeName || '').trim().toLocaleLowerCase());

export function campusNameForCourse(college, course) {
  const collegeName = String(college?.collegeName || '').trim();
  const campusParts = String(course?.campus || '').split('\u00b7').map(value => value.trim()).filter(Boolean);
  const campus = campusParts[campusParts.length - 1] || '';
  if (!campus || campus.toLocaleLowerCase() !== collegeName.toLocaleLowerCase()) return campus;

  const courseCity = String(course?.city || college?.city || '').trim().toLocaleLowerCase();
  const branches = collegeBranches(college);
  const cityMatches = courseCity ? branches.filter(location => location.city.toLocaleLowerCase() === courseCity) : [];
  if (cityMatches.length === 1) return cityMatches[0].campus;
  return cityMatches.length === 0 && branches.length === 1 ? branches[0].campus : '';
}

export function campusOptionsForCourse(college, courseName = '') {
  if (!college) return [];
  const collegeName = String(college.collegeName || '').trim();
  const requestedCourse = String(courseName || '').trim().toLocaleLowerCase();
  const matchingCourses = requestedCourse
    ? (college.courses || []).filter(course => String(course?.courseName || '').trim().toLocaleLowerCase() === requestedCourse)
    : [];
  const catalogCampuses = [...new Set(matchingCourses
    .map(course => campusNameForCourse(college, course))
    .filter(campus => campus && campus.toLocaleLowerCase() !== collegeName.toLocaleLowerCase()))];
  if (catalogCampuses.length) return catalogCampuses;
  return [...new Set(collegeBranches(college).map(location => location.campus))];
}

export function normalizedAdmissionCampus(collegeCatalog, collegeName, courseName, currentCampus) {
  const college = collegeCatalog.find(item => String(item?.collegeName || '').trim().toLocaleLowerCase() === String(collegeName || '').trim().toLocaleLowerCase());
  const currentParts = String(currentCampus || '').split('\u00b7').map(value => value.trim()).filter(Boolean);
  const current = currentParts[currentParts.length - 1] || '';
  const normalizedCollegeName = String(collegeName || '').trim().toLocaleLowerCase();
  if (!college) return current.toLocaleLowerCase() === normalizedCollegeName ? '' : current;

  const options = campusOptionsForCourse(college, courseName);
  const match = options.find(campus => campus.toLocaleLowerCase() === current.toLocaleLowerCase());
  if (match) return match;
  if (current && current.toLocaleLowerCase() !== normalizedCollegeName) return current;
  return options.length === 1 ? options[0] : '';
}
