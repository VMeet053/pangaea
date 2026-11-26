import { ExternalLink, Link2 } from 'lucide-react';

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
    title: 'Indian government links',
    links: [
      { name: 'Passport Seva', url: 'https://www.passportindia.gov.in/psp' },
      { name: 'VFS Global - Australia visa (India)', url: 'https://visa.vfsglobal.com/aus/en/ind/login' },
    ],
  },
];

export default function UsefulLinks() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
          <Link2 size={24} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Useful Links</h1>
          <p className="mt-1 text-sm text-slate-500">Quick access to Australian and Indian government and visa resources.</p>
        </div>
      </header>

      {LINK_GROUPS.map((group, index) => (
        <section key={group.title} className="space-y-3" aria-labelledby={`useful-links-group-${index}`}>
          <h2 id={`useful-links-group-${index}`} className="text-lg font-semibold text-slate-800">{group.title}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {group.links.map(item => (
              <a
                key={`${group.title}-${item.name}`}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex min-h-16 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
              >
                <span>{item.name}</span>
                <ExternalLink className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-sky-700" aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
