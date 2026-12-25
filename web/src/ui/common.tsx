import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { onError } from '../lib/errors';
import { X } from './Icons';

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus();
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head"><h2>{title}</h2><button className="icon-btn" aria-label="Close" onClick={onClose}><X /></button></div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, error }: { label: string; children: ReactNode; error?: string }) {
  const id = useId();
  // Associate the label with its single control so screen readers announce it.
  const control = isValidElement(children) ? cloneElement(children as ReactElement<{ id?: string }>, { id: (children as ReactElement<{ id?: string }>).props.id ?? id }) : children;
  const forId = isValidElement(children) ? ((children as ReactElement<{ id?: string }>).props.id ?? id) : undefined;
  return <div className="field"><label htmlFor={forId}>{label}</label>{control}{error && <span className="err" role="alert">{error}</span>}</div>;
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return <div className="empty"><b>{title}</b>{hint && <div>{hint}</div>}{action && <div style={{ marginTop: 14 }}>{action}</div>}</div>;
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return <div className="stack" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ width: `${95 - i * 9}%`, height: 16 }} />)}</div>;
}

export function Toasts() {
  const [items, setItems] = useState<{ id: number; msg: string }[]>([]);
  useEffect(() => onError((msg) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-3), { id, msg }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 7000);
  }), []);
  return <div className="toasts" role="status" aria-live="polite">{items.map((i) => <div key={i.id} className="toast">{i.msg}</div>)}</div>;
}

export function ProgressBar({ value }: { value: number }) {
  return <div className="bar" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${value}%` }} /></div>;
}
