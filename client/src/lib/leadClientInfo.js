/**
 * Resolve the profile for the selected service. The primary service keeps the
 * legacy lead-level fields as a fallback; additional services must use only
 * their own profile so their data never leaks across services.
 */
export function getServiceLeadClientInfo(lead, serviceIndex = -1) {
  if (!lead || typeof lead !== 'object') return {};

  const services = Array.isArray(lead.services) ? lead.services : [];
  if (!Number.isInteger(serviceIndex) || serviceIndex < 0 || !services[serviceIndex]) {
    return lead;
  }

  const serviceProfile = services[serviceIndex]?.clientInfo;
  const profile = serviceProfile && typeof serviceProfile === 'object' ? serviceProfile : {};
  return serviceIndex === 0 ? { ...lead, ...profile } : profile;
}
