import React, { useState } from 'react';
import { australiaVisaFees, calculateVisaFee } from '../lib/australiaVisaFees';

const POINTS_URL = 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/skilled-independent-189/points-table';
const OFFICIAL_CALCULATOR_URL = 'https://immi.homeaffairs.gov.au/help-support/tools/points-calculator';
const VISA_LIST_URL = 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing';
const VISA_PRICING_URL = 'https://immi.homeaffairs.gov.au/visas/visa-pricing-estimator';
const money = value => `A$${Number(value || 0).toLocaleString('en-AU', { maximumFractionDigits: 2 })}`;
const number = value => Math.max(0, Number(value) || 0);
const Link = ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-indigo-700 underline font-semibold">{children}</a>;
const Field = ({ label, value, onChange, min = 0, disabled = false, placeholder }) => (
  <label className="block text-xs font-bold text-slate-600">
    {label}
    <input type="number" min={min} step="any" value={value} disabled={disabled} placeholder={placeholder} onChange={event => onChange(event.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg p-2 bg-white text-slate-800 disabled:bg-slate-100" />
  </label>
);
const Select = ({ label, value, onChange, options }) => (
  <label className="block text-xs font-bold text-slate-600">
    {label}
    <select value={value} onChange={event => onChange(event.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg p-2 bg-white text-slate-800">
      {options.map(([score, text]) => <option key={`${score}-${text}`} value={score}>{text}</option>)}
    </select>
  </label>
);

function PointsCalculator() {
  const [subclass, setSubclass] = useState('189');
  const [age, setAge] = useState('outside');
  const [english, setEnglish] = useState('0');
  const [overseas, setOverseas] = useState('0');
  const [australian, setAustralian] = useState('0');
  const [education, setEducation] = useState('0');
  const [specialist, setSpecialist] = useState(false);
  const [australianStudy, setAustralianStudy] = useState(false);
  const [communityLanguage, setCommunityLanguage] = useState(false);
  const [regionalStudy, setRegionalStudy] = useState(false);
  const [professionalYear, setProfessionalYear] = useState(false);
  const [partner, setPartner] = useState('0');
  const employment = Math.min(20, number(overseas) + number(australian));
  const agePoints = { '18-24': 25, '25-32': 30, '33-39': 25, '40-44': 15 }[age] || 0;
  const nominationPoints = { 190: 5, 491: 15 }[subclass] || 0;
  const total = agePoints + number(english) + employment + number(education) + (specialist ? 10 : 0) +
    (australianStudy ? 5 : 0) + (communityLanguage ? 5 : 0) + (regionalStudy && australianStudy ? 5 : 0) +
    (professionalYear ? 5 : 0) + number(partner) + nominationPoints;
  const breakdown = [
    ['Age', agePoints], ['English', number(english)], ['Skilled employment', employment],
    ['Education', number(education)], ['Specialist education', specialist ? 10 : 0],
    ['Australian study', australianStudy ? 5 : 0], ['Community language', communityLanguage ? 5 : 0],
    ['Regional study', regionalStudy && australianStudy ? 5 : 0], ['Professional Year', professionalYear ? 5 : 0],
    ['Partner', number(partner)], ['Nomination / sponsorship', nominationPoints]
  ];
  return <div className="space-y-4">
    <div className="border-b pb-2"><h3 className="font-extrabold text-slate-800 uppercase">Australia Skilled Migration Points Calculator</h3><p className="text-xs text-slate-500">Subclass 189, 190 and 491 points test</p></div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Select label="Visa pathway" value={subclass} onChange={setSubclass} options={[[189, 'Skilled Independent (189) — no nomination points'], [190, 'Skilled Nominated (190) — +5'], [491, 'Skilled Work Regional (491) — +15']]} />
      <Select label="Age at invitation" value={age} onChange={setAge} options={[['outside', 'Outside 18–44 (0)'], ['18-24', '18–24 (25)'], ['25-32', '25–32 (30)'], ['33-39', '33–39 (25)'], ['40-44', '40–44 (15)']]} />
      <Select label="English" value={english} onChange={setEnglish} options={[[0, 'Competent (0)'], [10, 'Proficient (10)'], [20, 'Superior (20)']]} />
      <Select label="Overseas skilled work, past 10 years" value={overseas} onChange={setOverseas} options={[[0, 'Under 3 years (0)'], [5, '3–4 years (5)'], [10, '5–7 years (10)'], [15, '8+ years (15)']]} />
      <Select label="Australian skilled work, past 10 years" value={australian} onChange={setAustralian} options={[[0, 'Under 1 year (0)'], [5, '1–2 years (5)'], [10, '3–4 years (10)'], [15, '5–7 years (15)'], [20, '8+ years (20)']]} />
      <Select label="Highest educational qualification" value={education} onChange={setEducation} options={[[0, 'No eligible qualification claimed (0)'], [10, 'Australian diploma/trade qualification (10)'], [10, 'Award recognised by assessing authority (10)'], [15, 'Recognised bachelor degree or higher (15)'], [20, 'Recognised doctorate (20)']]} />
      <Select label="Partner status / skills" value={partner} onChange={setPartner} options={[[0, 'Partner does not meet a points category (0)'], [5, 'Partner is an applicant and has competent English (5)'], [10, 'Partner is an applicant and meets age, English and skills criteria (10)'], [10, 'Single, or partner is Australian citizen / permanent resident (10)']]} />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
      {[[specialist, setSpecialist, 'Eligible Australian specialist education (+10)'], [australianStudy, setAustralianStudy, 'Meet Australian study requirement (+5)'], [communityLanguage, setCommunityLanguage, 'Credentialled community language (+5)'], [regionalStudy, setRegionalStudy, 'Study in designated regional area (+5)'], [professionalYear, setProfessionalYear, 'Eligible Professional Year in Australia (+5)']].map(([checked, setChecked, label]) => <label key={label} className={`flex items-start gap-2 rounded-lg border p-2 ${label.startsWith('Study in') && !australianStudy ? 'border-slate-200 bg-slate-50 text-slate-400' : 'border-slate-200'}`}><input className="mt-0.5" type="checkbox" checked={checked} disabled={label.startsWith('Study in') && !australianStudy} onChange={event => setChecked(event.target.checked)} />{label}</label>)}
    </div>
    {!australianStudy && regionalStudy && <p className="text-xs font-semibold text-amber-700">Regional study points require the Australian study requirement, so they are not included.</p>}
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {breakdown.filter(([, score]) => score > 0).map(([label, score]) => <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><span className="block text-[10px] uppercase font-bold text-slate-500">{label}</span><strong className="text-slate-800">+{Math.floor(score)}</strong></div>)}
    </div>
    <div className={`${total >= 65 ? 'bg-emerald-50 border-emerald-200' : 'bg-indigo-50 border-indigo-100'} border rounded-xl p-4 text-center`}><span className="block text-xs font-bold uppercase text-slate-600">Indicative points for subclass {subclass}</span><strong className={`text-3xl font-black ${total >= 65 ? 'text-emerald-700' : 'text-indigo-700'}`}>{Math.floor(total)}</strong><span className="block text-xs text-slate-600">Minimum threshold: 65 points. {total >= 65 ? 'Threshold reached; an invitation is not guaranteed.' : `${65 - Math.floor(total)} more points needed to reach the threshold.`}</span></div>
    <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900"><strong>Important:</strong> Employment points are capped at 20 combined. Only your highest educational qualification scores. Select nomination/sponsorship points only when applying under the matching visa pathway.</div>
    <p className="text-xs text-slate-500">This is an indicative tool; every claim must meet the detailed legal requirements at invitation. Verify with the <Link href={POINTS_URL}>official points table</Link> and <Link href={OFFICIAL_CALCULATOR_URL}>Home Affairs points calculator</Link>.</p>
  </div>;
}

function FundsCalculator() {
  const [tuition, setTuition] = useState('30000');
  const [spouseCount, setSpouseCount] = useState('0');
  const [childCount, setChildCount] = useState('0');
  const [visa, setVisa] = useState('0');
  const [available, setAvailable] = useState('0');
  const spouses = Math.floor(number(spouseCount));
  const children = Math.floor(number(childCount));
  const living = 29710 + spouses * 10394 + children * 4449;
  const travel = 2000 + spouses * 2000 + children * 1000;
  const insurance = 3000 + spouses * 3000 + children * 1500;
  const budget = [tuition, living, travel, insurance, visa].reduce((sum, value) => sum + number(value), 0);
  return <div className="space-y-4"><div className="border-b pb-2"><h3 className="font-extrabold text-slate-800 uppercase">Australia Fund Summary</h3><p className="text-xs text-slate-500">Budget worksheet in AUD</p></div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Field label="Additional spouse applicants" value={spouseCount} onChange={value => setSpouseCount(String(Math.floor(number(value))))} />
      <Field label="Additional child applicants" value={childCount} onChange={value => setChildCount(String(Math.floor(number(value))))} />
      <Field label="Tuition / study costs (AUD)" value={tuition} onChange={setTuition} />
      <Field label="Living costs (AUD)" value={String(living)} disabled />
      <Field label="Travel / relocation (AUD)" value={String(travel)} disabled />
      <Field label="Insurance / health (AUD)" value={String(insurance)} disabled />
      <Field label="Visa and other costs (AUD)" value={visa} onChange={setVisa} />
      <Field label="Available funds (AUD)" value={available} onChange={setAvailable} />
    </div>
    <p className="text-xs text-slate-500">Includes one primary applicant. Dependent costs update automatically: spouse living A$10,394, travel A$2,000 and insurance A$3,000; each child living A$4,449, travel A$1,000 and insurance A$1,500.</p>
    <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 text-center"><span className="block text-xs font-bold uppercase text-slate-600">Planned costs</span><strong className="text-3xl font-black text-emerald-700">{money(budget)}</strong><span className="block text-xs text-slate-600">{number(available) >= budget ? `Remaining ${money(number(available) - budget)}` : `Shortfall ${money(budget - number(available))}`}</span></div>
    <p className="text-xs text-slate-500">Planning totals only. Check the <Link href={VISA_LIST_URL}>requirements for the chosen visa</Link>.</p>
  </div>;
}

const initialVisa = australiaVisaFees.find(visa => visa.subclass === '189' && visa.stream.includes('Points-tested'));
const feeValue = value => value == null ? '' : String(value);

function VisaFeeCalculator() {
  const [visaId, setVisaId] = useState(initialVisa.id);
  const [search, setSearch] = useState('');
  const [primary, setPrimary] = useState(feeValue(initialVisa.base));
  const [adultCount, setAdultCount] = useState('0');
  const [adultFee, setAdultFee] = useState(feeValue(initialVisa.adult));
  const [childCount, setChildCount] = useState('0');
  const [childFee, setChildFee] = useState(feeValue(initialVisa.child));
  const [otherFee, setOtherFee] = useState('0');
  const [subsequentFee, setSubsequentFee] = useState(feeValue(initialVisa.subsequent));
  const [includeSubsequent, setIncludeSubsequent] = useState(false);
  const visa = australiaVisaFees.find(item => item.id === visaId);
  const adultNA = visa.adult === null;
  const childNA = visa.child === null;
  const hasSubsequent = visa.subsequent !== null;
  const matches = australiaVisaFees.filter(item =>
    `${item.subclass} ${item.stream} ${item.category}`.toLowerCase().includes(search.trim().toLowerCase()));
  const groups = [...new Set(matches.map(item => item.category))];
  const selectVisa = value => {
    const preset = australiaVisaFees.find(item => item.id === value);
    setVisaId(value);
    setPrimary(feeValue(preset.base));
    setAdultFee(feeValue(preset.adult));
    setChildFee(feeValue(preset.child));
    setSubsequentFee(feeValue(preset.subsequent));
    setAdultCount('0');
    setChildCount('0');
    setOtherFee('0');
    setIncludeSubsequent(false);
  };
  const entered = primary !== '' && (number(adultCount) === 0 || adultFee !== '') &&
    (number(childCount) === 0 || childFee !== '') && (!includeSubsequent || subsequentFee !== '');
  const total = calculateVisaFee({ primary, adultCount, adultFee, childCount, childFee, otherFee,
    subsequentFee, includeSubsequent: hasSubsequent && includeSubsequent });
  const visaLabel = item => `${item.subclass} - ${item.stream} (${item.base === null ? 'N/A' : item.base === 0 ? 'Nil' : money(item.base)})`;
  return <div className="space-y-4">
    <div className="border-b pb-2"><h3 className="font-extrabold text-slate-800 uppercase">Australia Visa Fee Calculator</h3><p className="text-xs text-slate-500">Fees auto-filled from your reference table in AUD; amounts can be edited</p></div>
    <label className="block text-xs font-bold text-slate-600">Search visa subclass or stream
      <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search e.g. 500, Student, Partner..." className="mt-1 w-full border border-slate-300 rounded-lg p-2 bg-white text-slate-800" />
    </label>
    <label className="block text-xs font-bold text-slate-600">Visa subclass / stream
      <select value={visaId} onChange={event => selectVisa(event.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg p-2 bg-white text-slate-800">
        {!matches.some(item => item.id === visaId) && <option value={visaId}>{visaLabel(visa)} - selected</option>}
        {groups.map(group => <optgroup key={group} label={group}>
          {matches.filter(item => item.category === group).map(item => <option key={item.id} value={item.id}>{visaLabel(item)}</option>)}
        </optgroup>)}
      </select>
    </label>
    {matches.length === 0 && <p className="text-xs text-slate-500">No matching visas. Clear search to see all options.</p>}
    <p className="text-xs text-slate-500">{visa.subclass} - {visa.stream}</p>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Field label="Primary applicant charge (AUD)" value={primary} onChange={setPrimary} placeholder={visa.base === null ? 'Not specified in reference' : undefined} />
      <Field label="Additional adults (18+)" value={adultCount} onChange={value => setAdultCount(String(Math.floor(number(value))))} disabled={adultNA} />
      <Field label="Charge per additional adult (AUD)" value={adultFee} onChange={setAdultFee} disabled={adultNA} placeholder={adultNA ? 'N/A' : undefined} />
      <Field label="Additional children (under 18)" value={childCount} onChange={value => setChildCount(String(Math.floor(number(value))))} disabled={childNA} />
      <Field label="Charge per additional child (AUD)" value={childFee} onChange={setChildFee} disabled={childNA} placeholder={childNA ? 'N/A' : undefined} />
      <Field label="Other applicable charges (AUD)" value={otherFee} onChange={setOtherFee} />
      <Field label="Subsequent temporary charge (AUD)" value={subsequentFee} onChange={setSubsequentFee} disabled={!hasSubsequent} placeholder={!hasSubsequent ? 'N/A' : undefined} />
    </div>
    {hasSubsequent && <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={includeSubsequent} onChange={event => setIncludeSubsequent(event.target.checked)} />Include subsequent temporary application charge: {money(subsequentFee)} (if applicable)</label>}
    <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-center"><span className="block text-xs font-bold uppercase text-slate-600">Estimated government fees</span><strong className="text-3xl font-black text-blue-700">{entered ? money(total) : 'Enter current charges'}</strong></div>
    <p className="text-xs text-slate-500">Charges vary by visa and application date. Get current amounts from the <Link href={VISA_PRICING_URL}>official Visa Pricing Estimator</Link> and <Link href={VISA_LIST_URL}>visa listing</Link>.</p>
  </div>;
}

export default function AustraliaCalculators({ type }) {
  if (type === 'points') return <PointsCalculator />;
  if (type === 'funds') return <FundsCalculator />;
  if (type === 'visa') return <VisaFeeCalculator />;
  return null;
}
