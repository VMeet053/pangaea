import React, { useEffect, useRef, useState } from 'react';
import { PenLine, Upload, X } from 'lucide-react';

export function SignaturePad({ label, value, onChange }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [mode, setMode] = useState('draw');

  const pointFor = event => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const startDrawing = event => {
    event.preventDefault();
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    const point = pointFor(event);
    drawing.current = true;
    canvas.setPointerCapture(event.pointerId);
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineWidth = 4;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = '#102f55';
  };

  const draw = event => {
    if (!drawing.current) return;
    event.preventDefault();
    const point = pointFor(event);
    const context = canvasRef.current.getContext('2d');
    context.lineTo(point.x, point.y);
    context.stroke();
  };

  const finishDrawing = event => {
    if (!drawing.current) return;
    drawing.current = false;
    if (canvasRef.current?.hasPointerCapture(event.pointerId)) canvasRef.current.releasePointerCapture(event.pointerId);
    const source = canvasRef.current;
    const context = source.getContext('2d');
    const { data, width, height } = context.getImageData(0, 0, source.width, source.height);
    let left = width, top = height, right = 0, bottom = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (data[(y * width + x) * 4 + 3] > 8) {
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
      }
    }
    if (right < left || bottom < top) {
      onChange('');
      return;
    }
    const padding = 12;
    left = Math.max(0, left - padding);
    top = Math.max(0, top - padding);
    right = Math.min(width, right + padding);
    bottom = Math.min(height, bottom + padding);
    const cropped = document.createElement('canvas');
    cropped.width = right - left;
    cropped.height = bottom - top;
    cropped.getContext('2d').drawImage(source, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
    onChange(cropped.toDataURL('image/png'));
  };

  const clear = () => {
    const canvas = canvasRef.current;
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    onChange('');
  };

  const uploadSignature = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      window.alert('Choose a PNG or JPG signature image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      window.alert('The signature image must be 2 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onChange(String(reader.result || ''));
      setMode('upload');
    };
    reader.readAsDataURL(file);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="mb-3 font-semibold text-slate-900">{label}</h3>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          aria-pressed={mode === 'draw'}
          onClick={() => setMode('draw')}
          className={`flex min-h-[76px] items-center gap-3 rounded-xl border p-3 text-left transition ${mode === 'draw' ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-100' : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-slate-50'}`}
        >
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${mode === 'draw' ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-600'}`}><PenLine size={19} aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block text-sm font-semibold text-slate-900">Draw signature</span><span className="mt-0.5 block text-xs text-slate-500">Use mouse, trackpad or touch.</span></span>
        </button>
        <label
          onClick={() => setMode('upload')}
          className={`flex min-h-[76px] cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition ${mode === 'upload' ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-100' : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-slate-50'}`}
        >
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${mode === 'upload' ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-600'}`}><Upload size={19} aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block text-sm font-semibold text-slate-900">Upload signature</span><span className="mt-0.5 block text-xs text-slate-500">Choose a PNG or JPG image.</span></span>
          <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={uploadSignature} />
        </label>
      </div>
      {mode === 'draw' ? (
        <canvas
          ref={canvasRef}
          width="840"
          height="200"
          aria-label={`${label} signature canvas`}
          className="h-28 w-full touch-none rounded-lg border border-dashed border-slate-300 bg-slate-50"
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={finishDrawing}
          onPointerCancel={finishDrawing}
        />
      ) : (
        <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-2">
          {value ? <img src={value} alt={`${label} preview`} className="max-h-full max-w-full object-contain" /> : <span className="text-sm text-slate-500">Select the Upload signature panel to choose an image.</span>}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-slate-500">
        <span>{value ? 'Signature captured' : 'Draw above or upload a PNG/JPG (max 2 MB).'}</span>
        {value && <button type="button" onClick={clear} className="font-semibold text-rose-700 hover:underline">Clear signature</button>}
      </div>
    </section>
  );
}

export function PlacementControls({ label, value, signature, onChange }) {
  const update = (key, next) => onChange(current => ({ ...current, [key]: Number(next) }));
  return (
    <section className="mt-3 rounded-xl border border-sky-100 bg-sky-50/60 p-3">
      <h4 className="mb-2 text-sm font-semibold text-slate-800">Adjust {label} position on PDF</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-medium text-slate-600">Left / right: {value.xOffset} pt
          <input type="range" min="-18" max="18" step="1" value={value.xOffset} onChange={event => update('xOffset', event.target.value)} className="mt-1 block w-full accent-sky-700" />
        </label>
        <label className="text-xs font-medium text-slate-600">Up / down: {value.yOffset} pt
          <input type="range" min="-18" max="18" step="1" value={value.yOffset} onChange={event => update('yOffset', event.target.value)} className="mt-1 block w-full accent-sky-700" />
        </label>
        <label className="text-xs font-medium text-slate-600">Size: {Math.round(value.scale * 100)}%
          <input type="range" min="0.5" max="1.5" step="0.05" value={value.scale} onChange={event => update('scale', event.target.value)} className="mt-1 block w-full accent-sky-700" />
        </label>
      </div>
      <div className="mt-3 flex h-16 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-white">
        {signature ? (
          <img src={signature} alt="" className="object-contain" style={{
            maxWidth: `${Math.min(90, 60 * value.scale)}%`,
            maxHeight: `${Math.min(90, 60 * value.scale)}%`,
            transform: `translate(${value.xOffset * 0.5}px, ${value.yOffset * -0.5}px)`,
          }} />
        ) : <span className="text-xs text-slate-400">Sign or upload above to preview placement</span>}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Live preview of the size and position on the PDF.</p>
    </section>
  );
}

export default function ManualAgreementSignatureModal({ open, kind, country, consultantName, onClose, onSubmit }) {
  const [consultantSignature, setConsultantSignature] = useState('');
  const [consultantConfirmed, setConsultantConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [consultantPlacement, setConsultantPlacement] = useState({ xOffset: 0, yOffset: 0, scale: 1 });

  useEffect(() => {
    if (!open) return;
    setConsultantSignature('');
    setConsultantConfirmed(false);
    setSubmitting(false);
    setError('');
    setConsultantPlacement({ xOffset: 0, yOffset: 0, scale: 1 });
  }, [open, kind]);

  if (!open) return null;
  const agreementName = kind === 'client' ? 'Client Agreement' : 'Payment Agreement';
  const ready = consultantSignature && consultantConfirmed && !submitting;

  const submit = async event => {
    event.preventDefault();
    if (!ready) return;
    setSubmitting(true);
    setError('');
    try {
      await onSubmit({ consultantSignature, consultantName, consultantConfirmed, consultantPlacement });
    } catch (submitError) {
      setError(submitError.response?.data?.detail || submitError.message || 'Could not save the signed agreement.');
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/60 p-3 sm:p-6" role="presentation">
      <div className="mx-auto my-4 w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="manual-sign-title">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-sky-700">Manual e-sign - {country || 'International address'}</p>
            <h2 id="manual-sign-title" className="mt-1 text-xl font-bold text-slate-900">Countersign {agreementName}</h2>
            <p className="mt-1 text-sm text-slate-600">The client has signed from their email link. Add the Pangaea signature to complete the agreement.</p>
          </div>
          <button type="button" onClick={onClose} disabled={submitting} aria-label="Close signature form" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={20} /></button>
        </header>

        <form onSubmit={submit} className="max-h-[calc(100vh-10rem)] space-y-5 overflow-y-auto p-5 sm:p-7">
          <SignaturePad label={`Pangaea consultant signature - ${consultantName || 'Consultant'}`} value={consultantSignature} onChange={setConsultantSignature} />
          <PlacementControls label="consultant" value={consultantPlacement} signature={consultantSignature} onChange={setConsultantPlacement} />

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
            <label className="flex items-start gap-3"><input type="checkbox" checked={consultantConfirmed} onChange={event => setConsultantConfirmed(event.target.checked)} className="mt-1 accent-sky-700" /><span>I confirm the Pangaea consultant signature is authorised.</span></label>
          </div>

          {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}
          <footer className="flex flex-col-reverse justify-end gap-2 border-t border-slate-200 pt-4 sm:flex-row">
            <button type="button" onClick={onClose} disabled={submitting} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50">Cancel</button>
            <button type="submit" disabled={!ready} className="rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{submitting ? 'Saving countersigned PDF...' : 'Complete and save signed PDF'}</button>
          </footer>
        </form>
      </div>
    </div>
  );
}
