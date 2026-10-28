import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { MonitorUp, ShieldCheck, Square } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';

const INTERVAL_MS = 60_000;
const MAX_DIMENSION = 960;

export default function ScreenCaptureAgent() {
  const { pendingCaptureStream, setPendingCaptureStream } = useAuth();
  const [stream, setStream] = useState(null);
  const [resumeAvailable, setResumeAvailable] = useState(() => localStorage.getItem('crmCaptureWasActive') === 'true');
  const [message, setMessage] = useState(() => localStorage.getItem('crmCaptureWasActive') === 'true'
    ? 'Capture paused after refresh. Click Resume Capture and approve the CRM tab again.'
    : '');
  const [uploading, setUploading] = useState(false);
  const [consentConfirmed, setConsentConfirmed] = useState(() => localStorage.getItem('crmCaptureConsent') === 'true');
  const videoRef = useRef(null);
  const timerRef = useRef(null);
  const streamRef = useRef(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!pendingCaptureStream) return;
    streamRef.current = pendingCaptureStream;
    setStream(pendingCaptureStream);
    localStorage.setItem('crmCaptureWasActive', 'true');
    setResumeAvailable(false);
    setMessage('CRM tab capture is active. A snapshot is saved every minute; stop it any time.');
    setPendingCaptureStream(null);
  }, [pendingCaptureStream, setPendingCaptureStream]);

  const stopCapture = useCallback(() => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    localStorage.removeItem('crmCaptureWasActive');
    setResumeAvailable(false);
    setStream(null);
    setUploading(false);
  }, []);

  const captureAndUpload = useCallback(async activeStream => {
    if (busyRef.current) return;
    const video = videoRef.current;
    if (!video || !activeStream?.active) return;
    busyRef.current = true;
    setUploading(true);
    try {
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) await new Promise(resolve => { video.onloadeddata = resolve; });
      const scale = Math.min(1, MAX_DIMENSION / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext('2d', { alpha: false }).drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.45));
      if (!blob) throw new Error('Could not encode the CRM tab capture.');
      const form = new FormData();
      form.append('file', blob, 'crm-tab-capture.jpg');
      await axios.post('/api/screen-captures', form);
      setMessage(`Last CRM tab snapshot saved at ${new Date().toLocaleTimeString()}.`);
    } catch (error) {
      setMessage(error.response?.data?.detail || error.message || 'Could not save CRM tab snapshot.');
    } finally {
      busyRef.current = false;
      setUploading(false);
    }
  }, []);

  const startCapture = async () => {
    setMessage('Select “This Tab” / the current CRM tab in the browser sharing prompt.');
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('This browser does not support tab capture. Use the CRM in a secure Chrome or Edge tab.');
      const nextStream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser', frameRate: 1 },
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'exclude',
      });
      const track = nextStream.getVideoTracks()[0];
      if (track?.getSettings().displaySurface !== 'browser') {
        nextStream.getTracks().forEach(item => item.stop());
        throw new Error('For privacy, choose only the current CRM browser tab. Full-screen and other-window capture are disabled.');
      }
      streamRef.current = nextStream;
      setStream(nextStream);
      localStorage.setItem('crmCaptureWasActive', 'true');
      setResumeAvailable(false);
      setMessage('CRM tab capture is active. A snapshot is saved every minute; stop it any time.');
      track.addEventListener('ended', stopCapture, { once: true });
    } catch (error) {
      if (error.name !== 'NotAllowedError') setMessage(error.message || 'Could not start tab capture.');
    }
  };

  useEffect(() => {
    if (!stream) return undefined;
    const video = videoRef.current;
    video.srcObject = stream;
    video.play().catch(() => setMessage('Keep the CRM tab visible so its snapshots can be captured.'));
    timerRef.current = window.setInterval(() => captureAndUpload(stream), INTERVAL_MS);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      stream.getTracks().forEach(track => track.stop());
      if (streamRef.current === stream) streamRef.current = null;
    };
  }, [stream, captureAndUpload]);

  useEffect(() => () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
  }, []);

  return <>
    <video ref={videoRef} muted playsInline className="fixed -left-[2000px] top-0 h-px w-px opacity-0" aria-hidden="true" />
    {stream ? <div role="status" aria-live="polite" className="fixed bottom-3 right-3 z-[80] flex max-w-[min(94vw,680px)] items-center gap-3 rounded-xl border border-emerald-300 bg-white px-4 py-3 text-sm text-slate-800 shadow-xl">
      <span className="relative flex h-3 w-3 shrink-0"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" /><span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-600" /></span>
      <span className="min-w-0"><strong className="block">CRM tab capture active</strong><span className="block truncate text-xs text-slate-600">Snapshots every minute · {uploading ? 'Saving snapshot…' : message}</span></span>
      <button type="button" onClick={stopCapture} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"><Square size={13} /> Stop</button>
    </div> : <div className="fixed bottom-3 right-3 z-[80] flex max-w-[min(94vw,600px)] flex-wrap items-center justify-end gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 text-xs text-slate-600 shadow-lg backdrop-blur">
      <div className="min-w-48 flex-1"><div className="mb-1 inline-flex items-center gap-1 font-semibold text-slate-700"><ShieldCheck size={14} /> CRM tab only · CEO can view captures</div><label className="flex cursor-pointer items-start gap-2 leading-4"><input type="checkbox" checked={consentConfirmed} onChange={event => { setConsentConfirmed(event.target.checked); localStorage.setItem('crmCaptureConsent', String(event.target.checked)); }} className="mt-0.5 accent-sky-800" /><span>I understand snapshots are saved every minute while capture is active. I will share only the CRM tab and avoid unrelated/private information.</span></label>{message && <p role="status" className="mt-1 text-amber-800">{message}</p>}</div>
      <button type="button" disabled={!consentConfirmed} onClick={startCapture} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sky-800 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"><MonitorUp size={14} /> {resumeAvailable ? 'Resume capture' : 'Start capture'}</button>
    </div>}
  </>;
}
