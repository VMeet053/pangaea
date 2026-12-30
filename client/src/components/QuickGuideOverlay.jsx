import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import QuickGuide from '../pages/QuickGuide';

export default function QuickGuideOverlay({ guidePaths, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  return <dialog ref={dialog} className="quick-guide-overlay" aria-label="Quick Guide" onCancel={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="quick-guide-overlay-inner">
      <button type="button" className="quick-guide-overlay-close" onClick={onClose} aria-label="Close guide"><X size={20} /></button>
      <QuickGuide guidePaths={guidePaths} onOpenPage={onClose} />
    </div>
  </dialog>;
}
