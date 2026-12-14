const CLIENT_INFO_FIELDS = [
  'fullName', 'firstName', 'lastName', 'gender', 'dateOfBirth', 'visaExpiryDate',
  'maritalStatus', 'passportNumber', 'countryOfPassport', 'passportIssueDate',
  'passportExpiryDate', 'passportIssuePlace', 'placeOfBirth', 'preferredVisa',
  'currentVisaType', 'travelledCountries', 'visaRejected', 'visaRejectedCountries',
  'phone', 'email', 'contactType', 'contactCode', 'emailType', 'addressType',
  'addressLine1', 'addressLine2', 'country', 'state', 'city', 'zipcode',
  'phoneNumbers', 'emailAddresses', 'addresses', 'facebookLink', 'twitterLink',
  'instagramLink', 'youtubeLink', 'linkedinLink', 'secondaryApplicants',
  'secondaryRelationship', 'secondaryFirstName', 'secondaryLastName', 'secondaryDob',
  'secondaryPassport', 'secondaryContactCode', 'secondaryContactNumber', 'secondaryEmail',
  'secondaryAddress',
];

const pickClientInfo = source => {
  if (!source || typeof source !== 'object') return {};
  return Object.fromEntries(CLIENT_INFO_FIELDS
    .filter(field => Object.prototype.hasOwnProperty.call(source, field))
    .map(field => [field, source[field]]));
};

/**
 * Resolve a service profile. New services inherit a snapshot when created;
 * older services without one fall back to the lead's existing client details.
 * Once a service has its own profile, its saved values take precedence.
 */
export function getServiceLeadClientInfo(lead, serviceIndex = -1) {
  if (!lead || typeof lead !== 'object') return {};

  const services = Array.isArray(lead.services) ? lead.services : [];
  if (!Number.isInteger(serviceIndex) || serviceIndex < 0 || !services[serviceIndex]) {
    return lead;
  }

  const leadProfile = pickClientInfo(lead);
  const primaryProfile = pickClientInfo(services[0]?.clientInfo);
  const inheritedProfile = { ...leadProfile, ...primaryProfile };
  const serviceProfile = pickClientInfo(services[serviceIndex]?.clientInfo);
  const profile = { ...inheritedProfile, ...serviceProfile };

  return serviceIndex === 0 ? { ...lead, ...profile } : profile;
}
