import { ExternalLink, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';

const OFFICIAL_FORM_1002 = 'https://immi.homeaffairs.gov.au/form-listing/forms/1002.pdf';

export default function ImpForms() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
          <FileText size={24} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">IMP FORMS</h1>
          <p className="mt-1 text-sm text-slate-500">Important immigration forms and working copies.</p>
        </div>
      </header>

      <section aria-labelledby="available-immigration-forms" className="space-y-3">
        <h2 id="available-immigration-forms" className="text-lg font-semibold text-slate-800">Available forms</h2>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <FileText size={22} aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-sky-700">Form 1002</p>
                <h3 className="mt-1 text-base font-semibold text-slate-900">Application by a subclass 445 dependent child for a permanent partner visa</h3>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
                  Working copy covering parent and child details, health and character questions, assistance, communications and declarations.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
              <Link to="/imp-forms/1002" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2">
                Open Form 1002
              </Link>
              <a href={OFFICIAL_FORM_1002} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2">
                Official PDF <ExternalLink size={15} aria-hidden="true" />
              </a>
            </div>
          </div>
        </article>
      </section>

      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
        Use the Department’s official PDF for final signing and lodgement. This CRM page is a working copy and does not send an application to Home Affairs.
      </p>
    </div>
  );
}
