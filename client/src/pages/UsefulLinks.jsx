import { useState } from 'react';
import { BadgeCheck, ExternalLink, Flag, Landmark, Link2, Mail, Search, X } from 'lucide-react';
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

function linkDomain(url) {
  if (url.startsWith('mailto:')) return 'Email contact';
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

export default function UsefulLinks() {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState('all');
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleGroups = LINK_GROUPS
    .filter(group => activeGroup === 'all' || activeGroup === group.title)
    .map(group => {
      const groupMatches = normalizedQuery && group.title.toLowerCase().includes(normalizedQuery);
      return {
        ...group,
        links: (groupMatches ? group.links : group.links.filter(item => `${item.name} ${item.url}`.toLowerCase().includes(normalizedQuery)))
          .map((item, index) => ({ ...item, groupTitle: group.title, id: `${group.title}-${index}-${item.url}` })),
      };
    })
    .filter(group => group.links.length > 0);
  const matchingLinks = visibleGroups.flatMap(group => group.links);
  const pagination = useClientPagination(matchingLinks, 12, `${activeGroup}:${normalizedQuery}`);
  const pageLinkIds = new Set(pagination.pageItems.map(item => item.id));
  const pageGroups = visibleGroups
    .map(group => ({ ...group, links: group.links.filter(item => pageLinkIds.has(item.id)) }))
    .filter(group => group.links.length > 0);
  const categoryIcons = [Landmark, BadgeCheck, Flag];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 pb-8">
      <header className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-sky-950 to-indigo-950 px-5 py-5 text-white shadow-sm sm:px-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full border-[24px] border-white/5" aria-hidden="true" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sky-200 ring-1 ring-white/10">
              <Link2 size={23} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-200">Resource directory</p>
              <h1 className="mt-0.5 text-2xl font-bold tracking-tight">Useful Links</h1>
              <p className="mt-1 text-sm text-slate-300">Trusted government, visa and skills assessment resources in one place.</p>
            </div>
          </div>
          <div className="relative w-full lg:max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              placeholder="Search by name or website..."
              aria-label="Search useful links"
              autoComplete="off"
              className="w-full rounded-xl border border-white/20 bg-white py-3 pl-10 pr-10 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-sky-300 focus:ring-4 focus:ring-sky-300/20"
            />
            {searchQuery && <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear link search"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
            ><X size={15} aria-hidden="true" /></button>}
          </div>
        </div>
        <div className="relative mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4 text-xs text-slate-300">
          <span className="rounded-full bg-white/10 px-3 py-1.5 font-semibold text-white">{LINK_GROUPS.reduce((count, group) => count + group.links.length, 0)} resources</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5">Official portals and authority contacts</span>
        </div>
      </header>

      <nav aria-label="Useful link categories" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <button type="button" onClick={() => setActiveGroup('all')} aria-pressed={activeGroup === 'all'} className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition ${activeGroup === 'all' ? 'border-sky-700 bg-sky-800 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50'}`}>
          <span><span className="block text-sm font-semibold">All resources</span><span className={`mt-0.5 block text-xs ${activeGroup === 'all' ? 'text-sky-100' : 'text-slate-500'}`}>Browse every category</span></span>
          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${activeGroup === 'all' ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'}`}>{LINK_GROUPS.reduce((count, group) => count + group.links.length, 0)}</span>
        </button>
        {LINK_GROUPS.map((group, index) => {
          const Icon = categoryIcons[index] || Link2;
          const selected = activeGroup === group.title;
          return <button key={group.title} type="button" onClick={() => setActiveGroup(group.title)} aria-pressed={selected} className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition ${selected ? 'border-sky-700 bg-sky-800 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50'}`}>
            <span className="flex min-w-0 items-center gap-2.5"><Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-sky-200' : 'text-sky-700'}`} aria-hidden="true" /><span className="min-w-0"><span className="block text-sm font-semibold leading-5">{group.title}</span><span className={`mt-0.5 block text-xs ${selected ? 'text-sky-100' : 'text-slate-500'}`}>Open category</span></span></span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${selected ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'}`}>{group.links.length}</span>
          </button>;
        })}
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div><h2 className="text-lg font-bold text-slate-900">{activeGroup === 'all' ? 'Browse resources' : activeGroup}</h2><p className="mt-0.5 text-sm text-slate-500">{matchingLinks.length} link{matchingLinks.length === 1 ? '' : 's'}{normalizedQuery ? ` matching “${searchQuery.trim()}”` : ''}</p></div>
        {activeGroup !== 'all' && <button type="button" onClick={() => setActiveGroup('all')} className="text-sm font-semibold text-sky-800 hover:text-sky-950">Show all categories</button>}
      </div>

      {pageGroups.length ? <div className="space-y-5">
        {pageGroups.map((group, index) => {
          const Icon = categoryIcons[LINK_GROUPS.findIndex(item => item.title === group.title)] || Link2;
          const fullGroup = visibleGroups.find(item => item.title === group.title);
          return <section key={group.title} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby={`useful-links-group-${index}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-800"><Icon size={17} aria-hidden="true" /></span><h3 id={`useful-links-group-${index}`} className="font-bold text-slate-900">{group.title}</h3></div>
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">{fullGroup?.links.length || 0} total</span>
            </div>
            <div className="grid gap-2.5 p-3 sm:grid-cols-2 sm:p-4 xl:grid-cols-3 2xl:grid-cols-4">
              {group.links.map(item => {
                const isEmailLink = item.url.startsWith('mailto:');
                return <a
                  key={item.id}
                  href={item.url}
                  target={isEmailLink ? undefined : '_blank'}
                  rel={isEmailLink ? undefined : 'noopener noreferrer'}
                  title={item.name}
                  className="group flex min-h-[82px] items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-slate-700 transition hover:border-sky-300 hover:bg-sky-50/70 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
                >
                  <span className="min-w-0"><span className="block text-sm font-semibold leading-5 text-slate-800 group-hover:text-sky-900">{item.name}</span><span className="mt-1.5 block truncate text-xs text-slate-500">{linkDomain(item.url)}</span></span>
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-400 transition group-hover:bg-white group-hover:text-sky-700">{isEmailLink ? <Mail size={15} aria-hidden="true" /> : <ExternalLink size={15} aria-hidden="true" />}</span>
                </a>;
              })}
            </div>
          </section>;
        })}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><PaginationControls {...pagination} onPageChange={pagination.setPage} loading={false} /></div>
      </div> : <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500" role="status">
        No useful links found for “{searchQuery.trim()}”. Clear the search or choose another category.
      </p>}
    </div>
  );
}
