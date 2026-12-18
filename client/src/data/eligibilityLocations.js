export const eligibilityLocations = {
  Australia: ['Adelaide', 'Brisbane', 'Cairns', 'Canberra', 'Darwin', 'Geelong', 'Gold Coast', 'Hobart', 'Melbourne', 'Newcastle', 'Perth', 'Sydney', 'Townsville'],
  Canada: ['Calgary', 'Edmonton', 'Halifax', 'Montreal', 'Ottawa', 'Toronto', 'Vancouver', 'Winnipeg'],
  'United Kingdom': ['Birmingham', 'Bristol', 'Edinburgh', 'Glasgow', 'Leeds', 'London', 'Manchester'],
  'New Zealand': ['Auckland', 'Christchurch', 'Dunedin', 'Hamilton', 'Wellington'],
  India: ['Ahmedabad', 'Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune'],
  'United States': ['Boston', 'Chicago', 'Los Angeles', 'New York', 'San Francisco', 'Seattle'],
};

const aliases = { au: 'Australia', aus: 'Australia', ca: 'Canada', uk: 'United Kingdom', gb: 'United Kingdom', 'great britain': 'United Kingdom', nz: 'New Zealand', in: 'India', usa: 'United States', us: 'United States', 'united states of america': 'United States' };
export function countryName(value) {
  const name = String(value || '').trim();
  const key = name.toLowerCase();
  return aliases[key] || Object.keys(eligibilityLocations).find(country => country.toLowerCase() === key) || name;
}

export const australianCityStates = {
  Adelaide: 'South Australia', Brisbane: 'Queensland', Cairns: 'Queensland', Canberra: 'Australian Capital Territory',
  Darwin: 'Northern Territory', Geelong: 'Victoria', 'Gold Coast': 'Queensland', Hobart: 'Tasmania',
  Melbourne: 'Victoria', Newcastle: 'New South Wales', Perth: 'Western Australia', Sydney: 'New South Wales', Townsville: 'Queensland',
};
