import { useState } from 'react';
import { ExternalLink, Link2, Mail, Search, X } from 'lucide-react';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const LINK_GROUPS = [
  {
    title: 'Australian government departments',
    links: [
      { name: 'VEVO visa holder enquiry', url: 'https://online.immi.gov.au/evo/firstParty?actionType=query' },
      { name: 'ImmiAccount login', url: 'https://online.immi.gov.au/lusc/login' },
      { name: 'AustLII - Migration case law search', url: 'https://www.austlii.edu.au/cgi-bin/sinosrch.cgi?method=auto;meta=%2Fau;query=title(migration);results=20;rank=on;callback=on;mask_path=au%2Fcases%2Fcth%2FARTA;view=date;submit=Search;sfield=full' },
      { name: 'Department of Home Affairs', url: 'https://www.homeaffairs.gov.au/' },
      { name: 'Australian Federal Police (AFP)', url: 'https://www.afp.gov.au/' },
      { name: 'Skilled occupation list', url: 'https://immi.homeaffairs.gov.au/visas/working-in-australia/skill-occupation-list' },
      { name: 'Global visa processing times', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-processing-times/global-visa-processing-times' },
      { name: 'Home Affairs complaints, compliments and suggestions', url: 'https://www.homeaffairs.gov.au/help-and-support/departmental-forms/online-forms/complaints-compliments-and-suggestions' },
      { name: 'ANZSCO search', url: 'https://www.anzscosearch.com/search/' },
      { name: 'Administrative Review Tribunal (ART)', url: 'https://www.art.gov.au/' },
      { name: 'Federal Circuit and Family Court of Australia', url: 'https://www.fcfcoa.gov.au/' },
      { name: 'Skills assessment authorities', url: 'https://immi.homeaffairs.gov.au/visas/working-in-australia/skills-assessment/assessing-authorities' },
      { name: 'CRICOS course search', url: 'https://cricos.education.gov.au/' },
    ],
  },
  {
    title: 'Australian skills assessment authorities',
    links: [
      { name: 'AACA - Architects Accreditation Council of Australia', url: 'http://www.aaca.org.au' },
      { name: 'AASW - Australian Association of Social Workers', url: 'http://www.aasw.asn.au' },
      { name: 'ACECQA - Australian Children’s Education and Care Quality Authority', url: 'https://www.acecqa.gov.au/' },
      { name: 'ACPSEM - Australasian College of Physical Scientists and Engineers in Medicine', url: 'http://www.acpsem.org.au' },
      { name: 'ACS - Australian Computer Society', url: 'http://www.acs.org.au' },
      { name: 'ACS - Data Scientist assessments', url: 'http://www.acs.org.au' },
      { name: 'ADC - Australian Dental Council', url: 'http://www.adc.org.au' },
      { name: 'AIMS - Australian Institute of Medical Scientists', url: 'http://www.aims.org.au' },
      { name: 'AIQS - Australian Institute of Quantity Surveyors', url: 'http://www.aiqs.com.au' },
      { name: 'AITSL - Australian Institute for Teaching and School Leadership', url: 'http://www.aitsl.edu.au' },
      { name: 'AMSA - Australian Maritime Safety Authority', url: 'http://www.amsa.gov.au' },
      { name: 'ANMAC - Australian Nursing and Midwifery Accreditation Council', url: 'http://www.anmac.org.au' },
      { name: 'ANZSNM - Australian and New Zealand Society of Nuclear Medicine', url: 'http://www.anzsnm.org.au' },
      { name: 'AOAC - Australasian Osteopathic Accreditation Council', url: 'http://www.osteopathiccouncil.org.au' },
      { name: 'AOPA - Australian Orthotic Prosthetic Association', url: 'https://www.aopa.org.au' },
      { name: 'APC - Australian Physiotherapy Council', url: 'http://www.physiocouncil.com.au' },
      { name: 'APharmC - Australian Pharmacy Council', url: 'https://www.pharmacycouncil.org.au' },
      { name: 'APS - Australian Psychological Society', url: 'http://www.psychology.org.au' },
      { name: 'ASMIRT - Australian Society of Medical Imaging and Radiation Therapy', url: 'http://www.asmirt.org' },
      { name: 'AVBC - Australasian Veterinary Boards Council', url: 'http://www.avbc.asn.au' },
      { name: 'CAANZ - Chartered Accountants Australia and New Zealand', url: 'https://www.charteredaccountantsanz.com/' },
      { name: 'CASA - Civil Aviation Safety Authority', url: 'http://www.casa.gov.au' },
      { name: 'CCEA - Council on Chiropractic Education Australasia', url: 'http://www.ccea.com.au' },
      { name: 'CMBA - Chinese Medicine Board of Australia', url: 'http://www.chinesemedicineboard.gov.au' },
      { name: 'Community Work Australia', url: 'https://communitywork.org.au' },
      { name: 'CPAA - CPA Australia', url: 'http://www.cpaaustralia.com.au' },
      { name: 'DAA - Dietitians Association of Australia', url: 'http://daa.asn.au' },
      { name: 'Engineers Australia', url: 'http://www.engineersaustralia.org.au' },
      { name: 'IML - Institute of Managers and Leaders', url: 'https://managersandleaders.com.au/' },
      { name: 'IPA - Institute of Public Accountants', url: 'http://www.publicaccountants.org.au' },
      { name: 'ISNSW - Institution of Surveyors NSW', url: 'https://www.surveyors.org.au' },
      { name: 'MedBA - Medical Board of Australia (AHPRA)', url: 'http://www.ahpra.gov.au' },
      { name: 'NAATI - National Accreditation Authority for Translators and Interpreters', url: 'http://www.naati.com.au' },
      { name: 'OCANZ - Optometry Council of Australia and New Zealand', url: 'http://www.ocanz.org' },
      { name: 'OTC - Occupational Therapy Council of Australia', url: 'http://www.otcouncil.com.au' },
      { name: 'PodBA - Podiatry Board of Australia', url: 'https://www.podiatryboard.gov.au/' },
      { name: 'SPA - Speech Pathology Australia', url: 'http://www.speechpathologyaustralia.org.au' },
      { name: 'TRA - Trades Recognition Australia', url: 'http://tradesrecognitionaustralia.gov.au' },
      { name: 'TRA - Trades assessments', url: 'http://tradesrecognitionaustralia.gov.au' },
      { name: 'VETASSESS', url: 'https://www.vetassess.com.au' },
      { name: 'VETASSESS - Non-trades assessments', url: 'https://www.vetassess.com.au/' },
      { name: 'Legal admissions - New South Wales', url: 'mailto:ag_lpab@agd.nsw.gov.au' },
      { name: 'Legal admissions - Queensland', url: 'mailto:admissions@qls.com.au' },
      { name: 'Legal admissions - South Australia', url: 'mailto:email@lawsocietysa.asn.au' },
      { name: 'Legal admissions - Tasmania', url: 'mailto:info@lst.org.au' },
      { name: 'Legal admissions - Victoria', url: 'mailto:lawadmissions@justice.vic.gov.au' },
      { name: 'Legal admissions - Western Australia', url: 'mailto:general@lpbwa.com' },
      { name: 'Legal admissions - Northern Territory', url: 'mailto:dwnsupcrtreg.doj@nt.gov.au' },
    ],
  },
  {
    title: 'Indian government links',
    links: [
      { name: 'Passport Seva', url: 'https://www.passportindia.gov.in/psp' },
      { name: 'VFS Global - Australia visa (India)', url: 'https://visa.vfsglobal.com/aus/en/ind/login' },
    ],
  },
];

export default function UsefulLinks() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('');
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const activeGroups = selectedGroup ? LINK_GROUPS.filter(group => group.title === selectedGroup) : LINK_GROUPS;
  const filteredLinks = activeGroups.flatMap(group => {
    const groupMatches = normalizedQuery && group.title.toLowerCase().includes(normalizedQuery);
    const links = groupMatches ? group.links : group.links.filter(item => `${item.name} ${item.url}`.toLowerCase().includes(normalizedQuery));
    return links.map(item => ({ ...item, groupTitle: group.title }));
  });
  const pagination = useClientPagination(filteredLinks, 12, `${selectedGroup}:${normalizedQuery}`);
  const visibleGroups = pagination.pageItems.reduce((groups, item) => {
    let group = groups.find(entry => entry.title === item.groupTitle);
    if (!group) { group = { title: item.groupTitle, links: [] }; groups.push(group); }
    group.links.push(item);
    return groups;
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
            <Link2 size={24} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">Useful Links</h1>
            <p className="mt-1 text-sm text-slate-500">Quick access to government, visa and skills assessment resources.</p>
          </div>
        </div>
        <div className="relative w-full sm:w-72 lg:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
            placeholder="Search useful links..."
            aria-label="Search useful links"
            autoComplete="off"
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-700 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
          />
          {searchQuery && <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Clear link search"
            className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
          ><X size={15} aria-hidden="true" /></button>}
        </div>
      </header>

      <nav aria-label="Filter useful links by category" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[{ title: '', label: 'All resources', description: 'Browse every category', count: LINK_GROUPS.reduce((total, group) => total + group.links.length, 0) }, ...LINK_GROUPS.map(group => ({ title: group.title, label: group.title, description: 'Open category', count: group.links.length }))].map(category => {
          const selected = selectedGroup === category.title;
          return (
            <button
              key={category.title || 'all-resources'}
              type="button"
              aria-pressed={selected}
              onClick={() => setSelectedGroup(category.title)}
              className={`flex min-h-20 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 ${selected ? 'border-sky-700 bg-sky-800 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-800 hover:border-sky-300 hover:bg-sky-50'}`}
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{category.label}</span>
                <span className={`mt-0.5 block text-xs ${selected ? 'text-sky-100' : 'text-slate-500'}`}>{category.description}</span>
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${selected ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-700'}`}>{category.count}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{selectedGroup || 'Browse resources'}</h2>
          <p className="mt-0.5 text-sm text-slate-500">{filteredLinks.length} {filteredLinks.length === 1 ? 'link' : 'links'}{normalizedQuery ? ' matching your search' : ''}</p>
        </div>
      </div>

      {visibleGroups.length ? visibleGroups.map((group, index) => (
        <section key={group.title} className="space-y-3" aria-labelledby={`useful-links-group-${index}`}>
          <h2 id={`useful-links-group-${index}`} className="text-lg font-semibold text-slate-800">{group.title}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {group.links.map(item => {
              const isEmailLink = item.url.startsWith('mailto:');
              return (
                <a
                  key={`${group.title}-${item.name}`}
                  href={item.url}
                  target={isEmailLink ? undefined : '_blank'}
                  rel={isEmailLink ? undefined : 'noopener noreferrer'}
                  className="group flex min-h-16 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
                >
                  <span>{item.name}</span>
                  {isEmailLink
                    ? <Mail className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-sky-700" aria-hidden="true" />
                    : <ExternalLink className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-sky-700" aria-hidden="true" />}
                </a>
              );
            })}
          </div>
        </section>
      )) : <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500" role="status">
        No useful links found for “{searchQuery.trim()}”.
      </p>}
      {filteredLinks.length > 0 && <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><PaginationControls {...pagination} onPageChange={pagination.setPage} /></div>}
    </div>
  );
}
