import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileText, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import { PlacementControls, SignaturePad } from '../components/ManualAgreementSignatureModal';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;

export default function SharedManualAgreement() {
  const [token, setToken] = useState('');
  const [agreement, setAgreement] = useState(null);
  const [pdfUrl, setPdfUrl] = useState('');
  const pdfUrlRef = useRef('');
  const [signature, setSignature] = useState('');
  const [placement, setPlacement] = useState({ xOffset: 0, yOffset: 0, scale: 1 });
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [pdfError, setPdfError] = useState('');

  const loadAgreementPdf = useCallback(async (accessToken, isActive = () => true) => {
    setPdfLoading(true);
    setPdfError('');
    try {
      const { data } = await axios.get('/api/digio/manual/public/pdf', {
        headers: { Authorization: `Bearer ${accessToken}` },
        responseType: 'blob',
      });
      const nextUrl = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
      if (!isActive()) {
        URL.revokeObjectURL(nextUrl);
        return;
      }
      if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
      pdfUrlRef.current = nextUrl;
      setPdfUrl(nextUrl);
    } catch {
      if (isActive()) setPdfError('The agreement preview could not be loaded. Retry to try again.');
    } finally {
      if (isActive()) setPdfLoading(false);
    }
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousStyles = {
      htmlHeight: html.style.height,
      htmlOverflowX: html.style.overflowX,
      htmlOverflowY: html.style.overflowY,
      bodyHeight: body.style.height,
      bodyOverflowX: body.style.overflowX,
      bodyOverflowY: body.style.overflowY,
    };
    html.style.height = 'auto';
    html.style.overflowX = 'hidden';
    html.style.overflowY = 'auto';
    body.style.height = 'auto';
    body.style.overflowX = 'hidden';
    body.style.overflowY = 'auto';

    return () => {
      html.style.height = previousStyles.htmlHeight;
      html.style.overflowX = previousStyles.htmlOverflowX;
      html.style.overflowY = previousStyles.htmlOverflowY;
      body.style.height = previousStyles.bodyHeight;
      body.style.overflowX = previousStyles.bodyOverflowX;
      body.style.overflowY = previousStyles.bodyOverflowY;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const accessToken = window.location.hash.slice(1).trim();
    const fail = message => {
      if (active) {
        setError(message);
        setLoading(false);
      }
    };

    if (!TOKEN_PATTERN.test(accessToken)) {
      fail('This signing link is invalid or unavailable. Ask your representative for a new link.');
      return () => { active = false; };
    }

    const headers = { Authorization: `Bearer ${accessToken}` };
    setToken(accessToken);
    loadAgreementPdf(accessToken, () => active);
    axios.get('/api/digio/manual/public', { headers }).then(details => {
      if (!active) return;
      setAgreement(details.data);
      setLoading(false);
    }).catch(requestError => {
      const status = requestError.response?.status;
      fail(status === 410
        ? 'This signing link has expired or the agreement changed. Ask your representative to send a new link.'
        : 'This signing link is invalid or unavailable. Ask your representative for a new link.');
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
      pdfUrlRef.current = '';
    };
  }, [loadAgreementPdf]);

  const submit = async event => {
    event.preventDefault();
    if (!token || !signature || !confirmed || saving) return;
    setSaving(true);
    setError('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const { data } = await axios.post('/api/digio/manual/public/sign', {
        clientSignature: signature,
        clientConfirmed: confirmed,
        clientPlacement: placement,
      }, { headers });
      setAgreement(current => ({ ...current, status: data.status }));
      loadAgreementPdf(token);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || requestError.message || 'Could not save your signature. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const refreshSigningStatus = async () => {
    if (!token || refreshing) return;
    setRefreshing(true);
    setError('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const { data } = await axios.get('/api/digio/manual/public', { headers });
      setAgreement(data);
      loadAgreementPdf(token);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not refresh signing status. Please try again.');
    } finally {
      setRefreshing(false);
    }
  };

  const clientSigned = ['pending_owner', 'completed'].includes(agreement?.status);
  const fullySigned = agreement?.status === 'completed';

  return (
    <main className="min-h-dvh bg-slate-50 px-4 py-7 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-5xl">
        <header className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-800"><FileText size={22} aria-hidden="true" /></span>
          <div><p className="text-xs font-bold uppercase tracking-wide text-sky-800">Pangaea Pathways</p><h1 className="text-lg font-semibold text-slate-900">Secure agreement signing</h1></div>
          <span className="ml-auto hidden items-center gap-1.5 text-xs font-medium text-slate-500 sm:flex"><ShieldCheck size={16} aria-hidden="true" />Private signing link</span>
        </header>

        {loading && <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600" role="status">Opening your agreement securely…</div>}
        {!loading && error && <section className="rounded-2xl border border-amber-200 bg-white p-6 shadow-sm" role="alert"><h2 className="font-semibold text-slate-900">Signing link unavailable</h2><p className="mt-2 text-sm leading-6 text-slate-600">{error}</p></section>}

        {!loading && agreement && <>
          <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <p className="text-xs font-bold uppercase tracking-wide text-sky-800">{agreement.agreementName}</p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">Hello {agreement.clientName}</h2>
            {fullySigned ? <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status"><CheckCircle2 size={20} className="mt-0.5 shrink-0" /><div><p className="font-semibold">Both signatures are complete.</p><p className="mt-1">Download the final signed agreement below.</p></div></div> : clientSigned ? <div className="mt-4 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 sm:flex-row sm:items-center sm:justify-between" role="status"><div className="flex items-start gap-3"><CheckCircle2 size={20} className="mt-0.5 shrink-0" /><div><p className="font-semibold">Your signature has been saved.</p><p className="mt-1">Pangaea Pathways will add its countersignature. Refresh to check when the final agreement is ready.</p></div></div><button type="button" onClick={refreshSigningStatus} disabled={refreshing} className="shrink-0 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-50">{refreshing ? 'Checking...' : 'Refresh status'}</button></div> : <><p className="mt-2 text-sm text-slate-600">Review the PDF below, then draw or upload your signature here and submit it securely. Pangaea Pathways will countersign after you.</p><p className="mt-2 text-xs text-slate-500">This link expires {new Date(agreement.expiresAt).toLocaleString()}.</p></>}
          </section>

          {fullySigned && pdfUrl && <div className="mb-4 flex justify-end"><a href={pdfUrl} download={`signed-${agreement.agreementName.toLowerCase().replaceAll(' ', '-')}.pdf`} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800">Download signed agreement</a></div>}

          {!clientSigned && <form id="client-signature-form" onSubmit={submit} className="mb-4 space-y-4 rounded-2xl border border-sky-200 bg-white p-5 shadow-sm sm:p-6">
            <SignaturePad label={`Your signature - ${agreement.clientName}`} value={signature} onChange={setSignature} />
            <PlacementControls label="client" value={placement} signature={signature} onChange={setPlacement} />
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-1 accent-sky-700" /><span>I confirm that I am signing this agreement myself and agree to submit this signature.</span></label>
            {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">{error}</p>}
            <div className="flex justify-end border-t border-slate-200 pt-4"><button type="submit" disabled={!signature || !confirmed || saving} className="rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Saving your signature…' : 'Submit my signature'}</button></div>
          </form>}

          {pdfLoading && !pdfUrl && <section className="mb-4 flex min-h-24 items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500" role="status">Loading agreement preview…</section>}
          {pdfError && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="alert"><span>{pdfError}</span><button type="button" onClick={() => loadAgreementPdf(token)} disabled={pdfLoading} className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 disabled:opacity-50">{pdfLoading ? 'Retrying…' : 'Retry PDF'}</button></div>}
          {pdfUrl && <section className="mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><h3 className="text-sm font-semibold text-slate-800">Agreement PDF</h3>{pdfLoading && <span className="text-xs text-slate-500" role="status">Refreshing…</span>}</div><iframe title="Agreement PDF" src={`${pdfUrl}#toolbar=0`} className="h-[55vh] min-h-80 w-full border-0 sm:h-[68vh]" /></section>}
        </>}
      </div>
    </main>
  );
}
