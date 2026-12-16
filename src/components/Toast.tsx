import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

export type ToastKind = 'success' | 'error' | 'warning' | 'info';
type ToastOptions = { title?: string; duration?: number };
type Notify = (kind: ToastKind, message: string, options?: ToastOptions) => void;
type ToastItem = { id: number; kind: ToastKind; title: string; message: string; duration: number };

const ToastContext = createContext<Notify | null>(null);
const titles: Record<ToastKind, string> = {
  success: 'Operación exitosa', error: 'Ocurrió un problema',
  warning: 'Revisá la información', info: 'Información',
};
const icons = { success: CheckCircle2, error: AlertCircle, warning: AlertTriangle, info: Info };

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error('ToastProvider no está disponible.');
  return notify;
}

function ToastCard({ item, dismiss }: { item: ToastItem; dismiss: (id: number) => void }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const remaining = useRef(item.duration);
  const Icon = icons[item.kind];
  useEffect(() => {
    if (paused || !item.duration) return;
    const started = performance.now();
    const timer = window.setTimeout(() => dismiss(item.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - started));
    };
  }, [paused, item.id, item.duration, dismiss]);

  return <div
    className={`cecla-toast cecla-toast--${item.kind}`}
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
  >
    <div className="cecla-toast-icon" aria-hidden="true"><Icon size={20} strokeWidth={2} /></div>
    <div className="cecla-toast-copy" role={item.kind === 'error' || item.kind === 'warning' ? 'alert' : 'status'} aria-atomic="true">
      <strong>{item.title}</strong><p>{item.message}</p>
    </div>
    <button className="cecla-toast-close" type="button" onClick={() => dismiss(item.id)} aria-label="Cerrar notificación"><X size={17} /></button>
    {item.duration > 0 && <div className="cecla-toast-track" aria-hidden="true"><span style={{ animationDuration: `${item.duration}ms`, animationPlayState: paused ? 'paused' : 'running' }} /></div>}
  </div>;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const dismiss = useCallback((id: number) => setItems(previous => previous.filter(item => item.id !== id)), []);
  const notify = useCallback<Notify>((kind, message, options) => {
    const item = { id: ++nextId.current, kind, message, title: options?.title ?? titles[kind], duration: options?.duration ?? (kind === 'success' ? 4500 : 8000) };
    setItems(previous => [...previous.filter(old => old.kind !== kind || old.message !== message), item].slice(-3));
  }, []);

  return <ToastContext.Provider value={notify}>
    {children}
    <div className="cecla-toast-stack" aria-label="Notificaciones">
      {items.map(item => <ToastCard key={item.id} item={item} dismiss={dismiss} />)}
    </div>
  </ToastContext.Provider>;
}
