import { ExternalLink, Link2, Mail } from 'lucide-react';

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
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
          <Link2 size={24} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Useful Links</h1>
          <p className="mt-1 text-sm text-slate-500">Quick access to government, visa and skills assessment resources.</p>
        </div>
      </header>

      {LINK_GROUPS.map((group, index) => (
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
      ))}
    </div>
  );
}
