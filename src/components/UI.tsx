import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { X, Search, Plus } from 'lucide-react';
import { money } from '../domain/model';
import { useToastModalHost } from './Toast';

export function Heading({
  title,
  sub,
  action,
  onAction,
}: {
  title: string;
  sub: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">CECLA / GESTIÓN</div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {action && <button className="primary" onClick={onAction}><Plus size={17} />{action}</button>}
    </div>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder = 'Buscar...',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search">
      <Search size={17} />
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {value && <button className="icon" onClick={() => onChange('')} aria-label="Limpiar búsqueda"><X size={15} /></button>}
    </div>
  );
}

export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const registerToastHost = useToastModalHost();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    registerToastHost(dialog, true);
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      registerToastHost(dialog, false);
      if (dialog.open) dialog.close();
      document.body.style.overflow = old;
    };
  }, [registerToastHost]);
  return (
    <dialog ref={ref} onCancel={(event) => { event.preventDefault(); close(); }} onClick={(event) => { if (event.target === ref.current) close(); }}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="icon" onClick={close} aria-label="Cerrar"><X /></button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export function Pill({ value }: { value: string }) {
  const variant = ['Pagada', 'Al día', 'Activo'].includes(value)
    ? 'green'
    : ['Vencida'].includes(value)
      ? 'red'
      : ['Archivado', 'Inactivo'].includes(value)
        ? 'gray'
        : ['Pago parcial'].includes(value)
          ? 'blue'
          : 'amber';
  return <span className={`pill ${variant}`}>{value}</span>;
}

export function Progress({ value }: { value: number }) {
  return <div className="progress" aria-label={`${value.toFixed(1)}%`}><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}

export function Metric({
  label,
  value,
  icon,
  detail,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  detail?: string;
}) {
  return (
    <div className="metric panel">
      <div className="metric-top"><span>{label}</span><span className="metric-icon">{icon}</span></div>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

export function Empty({ text = 'Todavía no hay información para mostrar.', action, onAction }: { text?: string; action?: string; onAction?: () => void }) {
  return (
    <div className="empty-state">
      <div className="empty-mark">CE</div>
      <b>{text}</b>
      {action && <button className="primary" onClick={onAction}><Plus size={16} />{action}</button>}
    </div>
  );
}

export function BalanceLine({
  total,
  paid,
  pending,
  rate,
}: {
  total: number;
  paid: number;
  pending: number;
  rate: number;
}) {
  return (
    <div className="balance-line">
      <div><small>Total previsto</small><b>{money(total)}</b></div>
      <div><small>Pagado</small><b>{money(paid)}</b></div>
      <div><small>Pendiente</small><b>{money(pending)}</b></div>
      <div className="balance-progress"><small>Porcentaje pagado</small><Progress value={rate} /><b>{rate.toFixed(1)}%</b></div>
    </div>
  );
}
