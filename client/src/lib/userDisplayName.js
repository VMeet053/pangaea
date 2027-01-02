const ROLE_OR_BRANCH_SUFFIX = /\s*\((?=[^)]*(?:branch|admin|director|founder|ceo|hr|manager|executive|officer|staff|employee))[^()]*\)\s*:?\s*$/i;

export function userDisplayName(user, fallback = 'Unnamed user') {
  const rawName = String(user?.name || user?.fullName || '').trim();
  const cleanName = rawName.replace(ROLE_OR_BRANCH_SUFFIX, '').trim();
  return cleanName || fallback;
}