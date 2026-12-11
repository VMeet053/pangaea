export function getSharedLeadClientInfo(lead) {
  if (!lead || typeof lead !== 'object') return {};

  const services = Array.isArray(lead.services) ? [...lead.services].reverse() : [];
  const serviceProfile = services.reduce((profile, service) => {
    if (service?.clientInfo && typeof service.clientInfo === 'object') {
      return { ...profile, ...service.clientInfo };
    }
    return profile;
  }, {});

  const populatedLeadFields = Object.fromEntries(
    Object.entries(lead).filter(([key, value]) => {
      if (key === 'services' || value === null || value === undefined || value === '') return false;
      if (Array.isArray(value)) return value.length > 0;
      if (typeof value === 'object') return Object.keys(value).length > 0;
      return true;
    }),
  );

  // The lead record wins when populated; older service-level values fill gaps.
  // Explicit clears are propagated to every service by the save endpoint.
  return { ...serviceProfile, ...populatedLeadFields };
}
