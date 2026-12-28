import { useEffect, useRef, useState, type FormEvent } from 'react';
import { NavLink, Routes, Route, useNavigate, useMatch, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, GraduationCap, Users, ClipboardList, Wallet, Clock, ChartPie,
  FileText, Settings, Menu, X, ArrowUpRight, ArrowLeft, Plus, Download,
  Edit3, Archive, LogOut, LockKeyhole, Mail, ShieldCheck, RefreshCw,
  Trash2, Phone, CalendarDays, BookOpen, Eye, EyeOff, PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell,
} from 'recharts';
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
  type User,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, firestore } from './lib/firebase';
import { repository, DataConflictError } from './services/repository';
import {
  type Database, type Course, type Student, type Enrollment, type Charge,
  balance, courseCharges, studentCharges, enrollmentCharges, makeCharges,
  money, paidFor, status, round, paymentBreakdownOf, paymentMethodLabel, paymentMethodDescription, sumPaymentBreakdown, monthsLabel, monthLabel, cooperadoraMonths, isSummerMonthlyCharge, summerCleanup,
} from './domain/model';
import { Heading, SearchBox, Modal, Pill, Progress, Metric, Empty, BalanceLine, Field } from './components/UI';
import { useToast } from './components/Toast';
import { CourseForm, StudentForm, EnrollmentForm, ChargeStatusForm } from './features/Forms';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

type Dialog =
  | { kind: 'course'; item?: Course }
  | { kind: 'student'; item?: Student; courseId?: string }
  | { kind: 'enrollment'; courseId?: string; studentId?: string; item?: Enrollment }
  | { kind: 'charge'; charge: Charge };

// UID institucional autorizado para el primer acceso de administración.
const BOOTSTRAP_ADMIN_UID = 'JQqxATARXQX5sQE3gf8wc1VD9pw1';
const BOOTSTRAP_ADMIN_EMAIL = 'admin@cecla.com';

const links = [
  { to: '/', label: 'Panel principal', icon: LayoutDashboard, section: 'GESTIÓN' },
  { to: '/cursos', label: 'Cursos', icon: GraduationCap },
  { to: '/alumnos', label: 'Alumnos', icon: Users },
  { to: '/inscripciones', label: 'Inscripciones', icon: ClipboardList },
  { to: '/cuotas', label: 'Estado de cuotas', icon: Wallet, section: 'ADMINISTRACIÓN' },
  { to: '/pendientes', label: 'Pagos pendientes', icon: Clock },
  { to: '/balance', label: 'Balances', icon: ChartPie, section: 'FINANZAS' },
  { to: '/reportes', label: 'Reportes', icon: FileText },
  { to: '/configuracion', label: 'Configuración', icon: Settings, section: 'SISTEMA' },
];

const searchText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
const match = (query: string, ...values: string[]) => {
  const words = searchText(query).trim().split(/\s+/).filter(Boolean);
  const text = searchText(values.join(' '));
  return words.every(word => text.includes(word)) || (/^[\d.\s()+-]+$/.test(query) && !!query.replace(/\D/g, '') && values.some(value => value.replace(/\D/g, '').includes(query.replace(/\D/g, ''))));
};
const studentName = (student?: Student) => student ? `${student.firstName} ${student.lastName}`.trim() : 'Alumno';

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvFile(name: string, rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    const raw = String(value);
    const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  downloadFile(name, '\ufeff' + rows.map(row => row.map(cell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}

function LoadingScreen({ message = 'Preparando CECLA Gestión…' }: { message?: string }) {
  return (
    <main className="loading-screen" role="status" aria-live="polite" aria-label={message}>
      <div className="loader-mark" aria-hidden="true">
        <span className="loader-orbit loader-orbit-outer" />
        <span className="loader-orbit loader-orbit-inner" />
        <span className="loader-orbit-dot loader-orbit-dot-one" />
        <span className="loader-orbit-dot loader-orbit-dot-two" />
        <span className="loader-logo-wrap">
          <img src="/cecla-logo.webp" alt="" />
        </span>
      </div>
      <div className="loader-copy">
        <strong>{message}</strong>
        <span className="loader-dots" aria-hidden="true"><i /><i /><i /></span>
      </div>
      <div className="loader-progress" aria-hidden="true"><span /></div>
      <span className="loader-caption">Centro de Capacitación Laboral N.º 111 · Las Parejas</span>
    </main>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.querySelector<HTMLElement>('.content')?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function LoginScreen({ onInstall, appInstalled }: { onInstall: () => void; appInstalled: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const notify = useToast();
  const [busy, setBusy] = useState(false);


  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    try { await signInWithEmailAndPassword(auth, email.trim(), password); }
    catch (reason) {
      const code = (reason as { code?: string }).code;
      notify('error', code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found'
        ? 'El correo o la contraseña no son correctos.'
        : 'No se pudo iniciar sesión. Revisá la conexión e intentá nuevamente.', { title: 'No se pudo ingresar' });
      setBusy(false);
    }
  }

  async function resetPassword() {
    if (!email.trim()) { notify('warning', 'Ingresá tu correo para enviarte el enlace de recuperación.'); return; }
    try { await sendPasswordResetEmail(auth, email.trim()); notify('success', 'Te enviamos un enlace para recuperar tu contraseña.', { title: 'Correo enviado' }); }
    catch { notify('error', 'No se pudo enviar el correo de recuperación. Verificá la dirección ingresada.'); }
  }

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-brand"><img src="/cecla-logo.webp" alt="Logo CECLA N.º 111" /><div><b>CECLA Gestión</b><span>Administración institucional</span></div></div>
        <div className="auth-intro"><span className="auth-kicker"><ShieldCheck size={14} /> ACCESO PRIVADO</span><h1>Bienvenido</h1><p>Ingresá con tu cuenta institucional para administrar cursos, alumnos y estados de cuotas.</p></div>
        <form onSubmit={submit} className="auth-form">
          <Field label="Correo electrónico"><div className="input-with-icon"><Mail size={17} /><input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Correo institucional" /></div></Field>
          <Field label="Contraseña"><div className="input-with-icon password-input">
            <LockKeyhole size={17} />
            <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Tu contraseña" />
            <button
              className="password-toggle"
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              aria-pressed={showPassword}
              title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div></Field>
          <button className="primary auth-submit" type="submit" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar al sistema'}</button>
          <button className="text-button" type="button" onClick={resetPassword}>¿Olvidaste tu contraseña?</button>
        </form>
        <div className="install-app-block">
          <button className="install-app-button" type="button" onClick={onInstall}>
            <Download size={16} /> {appInstalled ? 'Aplicación instalada' : 'Instalar CECLA Gestión'}
          </button>
          <small>Accedé más rápido desde el escritorio o la pantalla de inicio.</small>
        </div>
        <div className="auth-foot"><LockKeyhole size={13} /> Conexión protegida por Firebase Authentication</div>
      </section>
      <div className="auth-caption">Centro de Capacitación Laboral N.º 111 · Las Parejas, Santa Fe</div>
    </main>
  );
}

function Dashboard({ db, navigate, onNewStudent }: {
  db: Database;
  navigate: (path: string) => void;
  onNewStudent: () => void;
}) {
  const [year, setYear] = useState('');
  const [courseId, setCourseId] = useState('');
  const [month, setMonth] = useState('');
  const [showAllCourses, setShowAllCourses] = useState(false);
  const years = [...new Set([...db.courses.map(c => c.year), ...db.enrollments.map(e => e.year)])].sort((a, b) => b - a);
  const yearEnrollments = db.enrollments.filter(e => !year || e.year === Number(year));
  const courseOptions = db.courses.filter(c => !year || c.year === Number(year) || yearEnrollments.some(e => e.courseId === c.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const courses = courseOptions.filter(c => !courseId || c.id === courseId);
  const courseIds = new Set(courses.map(c => c.id));
  const enrollments = yearEnrollments.filter(e => courseIds.has(e.courseId));
  const enrollmentIds = new Set(enrollments.map(e => e.id));
  const activeCourses = courses.filter(c => c.active);
  const activeCourseIds = new Set(activeCourses.map(c => c.id));
  const studentById = new Map(db.students.map(s => [s.id, s]));
  const courseById = new Map(db.courses.map(c => [c.id, c]));
  const activeEnrollments = enrollments.filter(e => e.active && activeCourseIds.has(e.courseId) && studentById.has(e.studentId));
  const activeStudentCount = new Set(activeEnrollments.map(e => e.studentId)).size;
  const allCharges = db.charges.filter(c => enrollmentIds.has(c.enrollmentId));
  const validPeriod = (period: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(period);
  const periods = [...new Set([...allCharges.map(c => c.period), ...enrollments.map(e => e.date.slice(0, 7))].filter(validPeriod))].sort().reverse();
  const charges = allCharges.filter(c => !month || c.period === month);
  const totals = balance(db, charges);
  const pendingCount = charges.filter(c => c.amount > paidFor(db, c.id)).length;
  const registration = balance(db, charges.filter(c => c.kind === 'registration'));
  const monthly = balance(db, charges.filter(c => c.kind !== 'registration'));
  const cleanup = summerCleanup(db);
  const monthlyMap = new Map<string, { period: string; paid: number; pending: number }>();
  for (const c of allCharges) {
    if (!validPeriod(c.period)) continue;
    const paid = paidFor(db, c.id, allCharges);
    const item = monthlyMap.get(c.period) ?? { period: c.period, paid: 0, pending: 0 };
    item.paid = round(item.paid + paid);
    item.pending = round(item.pending + Math.max(0, c.amount - paid));
    monthlyMap.set(c.period, item);
  }
  const monthData = [...monthlyMap.values()].sort((a, b) => a.period.localeCompare(b.period));
  const previousMonth = (period: string) => {
    const [y, m] = period.split('-').map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  };
  const visibleMonths = month
    ? [previousMonth(month), month].map(period => monthlyMap.get(period) ?? { period, paid: 0, pending: 0 })
    : monthData.slice(-12);
  const previous = month ? monthlyMap.get(previousMonth(month)) : undefined;
  const change = previous && previous.paid > 0 ? ((totals.paid - previous.paid) / previous.paid) * 100 : null;
  const distribution = [
    { name: 'Pagado', value: totals.paid, color: '#237e69' },
    { name: 'Pendiente', value: totals.pending, color: '#d49a48' },
  ].filter(item => item.value > 0);
  const enrollmentById = new Map(enrollments.map(e => [e.id, e]));
  const chargesByCourse = new Map<string, Charge[]>();
  for (const charge of charges) {
    const id = enrollmentById.get(charge.enrollmentId)?.courseId;
    if (id) {
      const group = chargesByCourse.get(id) ?? [];
      group.push(charge);
      chargesByCourse.set(id, group);
    }
  }
  const courseStats = courses.map(c => ({
    course: c,
    students: new Set(activeEnrollments.filter(e => e.courseId === c.id).map(e => e.studentId)).size,
    finance: balance(db, chargesByCourse.get(c.id) ?? []),
  })).sort((a, b) => b.students - a.students || a.course.name.localeCompare(b.course.name, 'es'));
  const maxStudents = Math.max(1, ...courseStats.map(c => c.students));
  const recent = enrollments.filter(e => studentById.has(e.studentId) && /^\d{4}-\d{2}-\d{2}/.test(e.date) && (!month || e.date.slice(0, 7) === month))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).slice(0, 6);
  const compactMoney = (value: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', notation: 'compact', maximumFractionDigits: 1 }).format(value);
  const shortPeriod = (period: string) => {
    const [y, m] = period.split('-').map(Number);
    return new Intl.DateTimeFormat('es-AR', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1))).replace('.', '');
  };
  const reset = () => { setYear(''); setCourseId(''); setMonth(''); setShowAllCourses(false); };
  const filtered = !!(year || courseId || month);
  const tooltipStyle = { border: '1px solid #e2e8f0', borderRadius: 10, fontSize: 12, boxShadow: '0 5px 18px rgba(20,40,60,.08)' };
  const metrics = [
    { label: 'Alumnos activos', value: String(activeStudentCount), detail: `${activeEnrollments.length} inscripciones activas`, Icon: Users, tone: 'blue' },
    { label: 'Cursos activos', value: String(activeCourses.length), detail: `${courses.length} cursos en la selección`, Icon: GraduationCap, tone: 'blue' },
    { label: 'Total pagado', value: money(totals.paid), detail: `${totals.rate.toFixed(0)}% del importe previsto`, Icon: Wallet, tone: 'green' },
    { label: 'Saldo pendiente', value: money(totals.pending), detail: `${pendingCount} conceptos con saldo`, Icon: Clock, tone: 'amber' },
  ];
  return <div className="dashboard-home dashboard-v3">
    <div className="dashboard-welcome">
      <div><h1>Panel principal</h1><p>Resumen académico y financiero</p></div>
      <button className="dashboard-primary-action" onClick={onNewStudent}><Plus size={16} /> Nuevo alumno</button>
    </div>
    <div className="dashboard-filters">
      <label>Ciclo lectivo<select value={year} onChange={e => { setYear(e.target.value); setCourseId(''); setMonth(''); setShowAllCourses(false); }}><option value="">Todos los ciclos</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</select></label>
      <label>Curso<select value={courseId} onChange={e => { setCourseId(e.target.value); setMonth(''); setShowAllCourses(false); }}><option value="">Todos los cursos</option>{courseOptions.map(c => <option key={c.id} value={c.id}>{c.name} ({c.year})</option>)}</select></label>
      <label>Mes de referencia<select value={month} onChange={e => setMonth(e.target.value)}><option value="">Todos los meses</option>{periods.map(p => <option key={p} value={p}>{monthLabel(p)}</option>)}</select></label>
      {filtered && <button className="dashboard-reset" onClick={reset}><X size={15} /> Limpiar</button>}
      <span className="dashboard-filter-note">El mes filtra los pagos y las últimas altas; alumnos y cursos reflejan el ciclo seleccionado.</span>
    </div>
    <div className="dashboard-kpis">
      {metrics.map(({ label, value, detail, Icon, tone }) => <article className={`dashboard-kpi dashboard-kpi-${tone}`} key={label}><div className="dashboard-kpi-top"><span>{label}</span><span className="dashboard-kpi-icon"><Icon size={18} /></span></div><strong>{value}</strong><small>{detail}</small></article>)}
    </div>
    {pendingCount > 0 && <aside className="dashboard-attention"><span className="dashboard-attention-icon"><Clock size={19} /></span><div><b>{pendingCount} {pendingCount === 1 ? 'concepto con saldo pendiente' : 'conceptos con saldo pendiente'}</b><small>{money(totals.pending)} por registrar (incluye pagos parciales; no necesariamente vencidos).</small></div><button onClick={() => navigate('/pendientes')}>Ver pendientes <ArrowUpRight size={15} /></button></aside>}
    {(cleanup.unpaid.length > 0 || cleanup.courses.length > 0 || cleanup.enrollments.length > 0) && <aside className="dashboard-attention dashboard-attention-info"><span className="dashboard-attention-icon"><Settings size={19} /></span><div><b>Actualización de Cooperadora</b><small>Hay registros anteriores de enero y febrero que podés revisar en Configuración.</small></div><button onClick={() => navigate('/configuracion')}>Revisar <ArrowUpRight size={15} /></button></aside>}
    <div className="dashboard-charts-grid">
      <section className="dashboard-card dashboard-chart-card dashboard-monthly-chart">
        <div className="dashboard-card-heading"><div><h2>Importes por período</h2><p>{month ? 'Mes seleccionado y mes anterior' : monthData.length > 12 ? 'Últimos 12 períodos registrados' : 'Cuotas e inscripciones por período de referencia'}</p></div><button className="dashboard-view-all" onClick={() => navigate('/balance')}>Balances <ArrowUpRight size={14} /></button></div>
        {change !== null && <div className="dashboard-comparison"><b>{change >= 0 ? '+' : ''}{change.toFixed(1)}%</b> pagado respecto al período anterior</div>}
        {visibleMonths.length && visibleMonths.some(m => m.paid > 0 || m.pending > 0) ? <>
          <div className="dashboard-chart-legend"><span><i className="legend-paid" /> Pagado</span><span><i className="legend-pending" /> Pendiente</span></div>
          <div className="dashboard-chart-canvas dashboard-monthly-canvas"><ResponsiveContainer width="100%" height="100%"><BarChart data={visibleMonths} margin={{ top: 8, right: 4, left: 0, bottom: 4 }} barGap={4}><CartesianGrid stroke="#e9eef3" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="period" tickFormatter={shortPeriod} axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 11 }} minTickGap={12} /><YAxis width={65} tickFormatter={compactMoney} axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10 }} /><Tooltip formatter={v => money(Number(v))} labelFormatter={v => monthLabel(String(v))} contentStyle={tooltipStyle} /><Bar dataKey="paid" name="Pagado" fill="#237e69" radius={[5, 5, 0, 0]} maxBarSize={30} /><Bar dataKey="pending" name="Pendiente" fill="#d49a48" radius={[5, 5, 0, 0]} maxBarSize={30} /></BarChart></ResponsiveContainer></div>
        </> : <div className="dashboard-chart-empty"><ChartPie size={24} /><b>Sin importes para este período</b><span>Los gráficos se completan con los pagos registrados.</span></div>}
      </section>
      <section className="dashboard-card dashboard-chart-card dashboard-distribution-chart">
        <div className="dashboard-card-heading"><div><h2>Estado de cobros</h2><p>Importe previsto: {money(totals.total)}</p></div><span className="dashboard-heading-icon"><Wallet size={17} /></span></div>
        {totals.total > 0 ? <><div className="dashboard-donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution} dataKey="value" nameKey="name" innerRadius="70%" outerRadius="92%" paddingAngle={distribution.length > 1 ? 3 : 0} stroke="none">{distribution.map(d => <Cell key={d.name} fill={d.color} />)}</Pie><Tooltip formatter={v => money(Number(v))} contentStyle={tooltipStyle} /></PieChart></ResponsiveContainer><div className="dashboard-donut-center"><strong>{totals.rate.toFixed(0)}%</strong><span>pagado</span></div></div><div className="dashboard-distribution-legend"><div><i className="legend-paid" /><span>Pagado</span><b>{money(totals.paid)}</b></div><div><i className="legend-pending" /><span>Pendiente</span><b>{money(totals.pending)}</b></div></div></> : <div className="dashboard-chart-empty"><Wallet size={24} /><b>Sin importes registrados</b></div>}
        <div className="dashboard-payment-split"><div><small>Inscripciones pagadas</small><b>{money(registration.paid)}</b></div><div><small>Cuotas pagadas</small><b>{money(monthly.paid)}</b></div></div>
      </section>
    </div>
    <div className="dashboard-main-grid dashboard-activity-grid">
      <section className="dashboard-card dashboard-courses-v3">
        <div className="dashboard-card-heading"><div><h2>Estado por curso</h2><p>Alumnos activos y avance de cobros</p></div><button className="dashboard-view-all" onClick={() => navigate('/cursos')}>Ver cursos <ArrowUpRight size={14} /></button></div>
        {courseStats.length ? <div className="dashboard-ranking">{(showAllCourses ? courseStats : courseStats.slice(0, 6)).map(({ course, students, finance }) => <button key={course.id} className="dashboard-rank-row" onClick={() => navigate(`/cursos/${course.id}`)}><span className="dashboard-rank-info"><b>{course.name}</b><small>{course.year}{!course.active ? ' · Archivado' : ''}</small><span className="dashboard-rank-track" aria-hidden="true"><i style={{ width: `${students / maxStudents * 100}%` }} /></span></span><span className="dashboard-rank-count"><b>{students}</b><small>alumnos</small></span><span className="dashboard-rank-finance"><b>{finance.total > 0 ? `${finance.rate.toFixed(0)}%` : '—'}</b><small>{finance.total > 0 ? money(finance.pending) + ' pend.' : 'Sin cuotas'}</small></span><ArrowUpRight size={14} /></button>)}</div> : <div className="dashboard-chart-empty"><GraduationCap size={24} /><b>No hay cursos en esta selección</b></div>}
        {courseStats.length > 6 && <button className="dashboard-text-link" onClick={() => setShowAllCourses(v => !v)}>{showAllCourses ? 'Ver menos' : `Mostrar los ${courseStats.length} cursos`}</button>}
      </section>
      <section className="dashboard-card dashboard-recent-v3">
        <div className="dashboard-card-heading"><div><h2>Últimas inscripciones</h2><p>Altas registradas por alumno y curso</p></div><button className="dashboard-view-all" onClick={() => navigate('/inscripciones')}>Ver todas <ArrowUpRight size={14} /></button></div>
        {recent.length ? <div className="dashboard-recent-list">{recent.map(e => { const s = studentById.get(e.studentId); return <button key={e.id} className="dashboard-recent-row" onClick={() => navigate(`/alumnos/${e.studentId}`)}><span className="dashboard-avatar">{((s?.firstName?.[0] ?? '') + (s?.lastName?.[0] ?? '')).toUpperCase() || 'A'}</span><span className="dashboard-recent-name"><b>{studentName(s)}</b><small>{courseById.get(e.courseId)?.name ?? 'Curso'}{!e.active ? ' · Inactiva' : ''}</small></span><time dateTime={e.date.slice(0, 10)}>{e.date.slice(0, 10).split('-').reverse().join('/')}</time><ArrowUpRight size={14} /></button>; })}</div> : <div className="dashboard-chart-empty"><ClipboardList size={24} /><b>Sin inscripciones recientes</b><span>Las altas con fecha registrada aparecerán aquí.</span></div>}
      </section>
    </div>
  </div>;
}

function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [db, setDb] = useState<Database | null>(null);
  const [loadError, setLoadError] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [menu, setMenu] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [appInstalled, setAppInstalled] = useState(false);
  const notify = useToast();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const nav = useNavigate();
  const { pathname } = useLocation();
  const pagePath = pathname.toLowerCase();
  const courseRoute = useMatch('/cursos/:id');
  const studentRoute = useMatch('/alumnos/:id');
  const [coursesQuery, setCoursesQuery] = useState('');
  const [coursesFilter, setCoursesFilter] = useState('all');
  const [studentsQuery, setStudentsQuery] = useState('');
  const [enrollmentsQuery, setEnrollmentsQuery] = useState('');
  const [chargesQuery, setChargesQuery] = useState('');
  const [chargesFilter, setChargesFilter] = useState('Todas');
  const [debtsFilter, setDebtsFilter] = useState('Pendientes');
  const [chargesConcept, setChargesConcept] = useState('all');
  const [chargesCourse, setChargesCourse] = useState('');
  const [chargesMethod, setChargesMethod] = useState<'all'|'cash'|'transfer'|'unspecified'>('all');
  const [financeYear, setFinanceYear] = useState('');
  const [financeMonth, setFinanceMonth] = useState('');
  const [financeCourse, setFinanceCourse] = useState('');
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const authGeneration = useRef(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const generation = ++authGeneration.current;
      const isCurrent = () => authGeneration.current === generation && auth.currentUser?.uid === user?.uid;
      setAuthReady(true); setAuthUser(null); setDb(null); setDialog(null); setMenu(false); setLoadError('');
      if (!user) {
        setCoursesQuery(''); setStudentsQuery(''); setEnrollmentsQuery(''); setChargesQuery('');
        setCoursesFilter('all'); setChargesFilter('Todas'); setDebtsFilter('Pendientes'); setChargesConcept('all'); setChargesCourse(''); setChargesMethod('all');
        setFinanceYear(''); setFinanceMonth(''); setFinanceCourse('');
        setSaving(false); return;
      }
      setSaving(true);
      try {
        const profileRef = doc(firestore, 'users', user.uid);
        let profile = await getDoc(profileRef);
        // Alta segura del perfil admin: solo el UID y correo institucional autorizados
        // pueden crear su propio documento inicial. La contraseña nunca se guarda en el código.
        if (!profile.exists()
          && user.uid === BOOTSTRAP_ADMIN_UID
          && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
          if (!isCurrent()) return;
          await setDoc(profileRef, { role: 'admin' });
          profile = await getDoc(profileRef);
        }
        if (!isCurrent()) return;
        if (!profile.exists() || profile.data().role !== 'admin') {
          notify('error', 'Esta cuenta no tiene permisos de administración. Contactá al responsable del sistema.', { title: 'Acceso denegado' }); await signOut(auth); setSaving(false); return;
        }
        // La primera carga inicializa el catálogo si está vacío.
        const data = await repository.load();
        if (isCurrent()) { setAuthUser(user); setDb(data); }
      } catch (reason) {
        if (!isCurrent()) return;
        setLoadError(reason instanceof Error ? reason.message : 'No se pudo conectar con Firebase.');
        notify('error', 'No se pudo cargar la información institucional.', { title: 'Error de conexión' });
        setAuthUser(user); setDb(null);
      } finally { if (isCurrent()) setSaving(false); }
    });
    return () => { ++authGeneration.current; unsubscribe(); };
  }, []);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setAppInstalled(standalone);

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setAppInstalled(true);
      setInstallPrompt(null);
      notify('success', 'CECLA Gestión quedó instalada en este dispositivo.', { title: 'Aplicación instalada' });
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  async function handleInstallApp() {
    if (appInstalled) {
      notify('info', 'CECLA Gestión ya está instalada en este dispositivo.');
      return;
    }
    if (installPrompt) {
      try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        notify('info', 'Se inició la instalación de CECLA Gestión.');
      } else {
        notify('info', 'Podés instalarla cuando quieras desde esta opción.');
      }
      } catch { notify('error', 'No se pudo iniciar la instalación. Intentá nuevamente desde el menú del navegador.'); }
      setInstallPrompt(null);
      return;
    }

    const userAgent = navigator.userAgent;
    if (/iPad|iPhone|iPod/.test(userAgent)) {
      notify('info', 'Para instalarla en iPhone/iPad: tocá Compartir en Safari y elegí “Agregar a pantalla de inicio”.');
    } else if (/Android/.test(userAgent)) {
      notify('info', 'Abrí el menú ⋮ del navegador y elegí “Instalar aplicación” o “Agregar a pantalla principal”.');
    } else {
      notify('info', 'Si tu navegador lo permite, abrí el menú del navegador y elegí “Instalar CECLA Gestión” o “Crear acceso directo”.');
    }
  }

  async function logout() {
    if (savingRef.current) { notify('info', 'Esperá a que termine el guardado para cerrar sesión.'); return; }
    try { await signOut(auth); notify('info', 'Cerraste sesión correctamente.', { title: 'Sesión cerrada' }); }
    catch { notify('error', 'No se pudo cerrar sesión. Intentá nuevamente.'); }
  }

  if (!authReady || (saving && !authUser)) return <LoadingScreen />;
  if (!authUser) return <LoginScreen onInstall={() => void handleInstallApp()} appInstalled={appInstalled} />;
  if (loadError) return <div className="connection-error"><img src="/cecla-logo.webp" alt="CECLA" /><h1>No se pudo cargar la información</h1><p>{loadError}</p><p>Verificá que Firestore esté creado y que las reglas permitan el acceso a tu cuenta administradora.</p><button className="primary" onClick={() => window.location.reload()}><RefreshCw size={16} /> Reintentar</button><button onClick={() => void logout()}>Cerrar sesión</button></div>;
  if (!db) return <LoadingScreen message="Cargando información…" />;

  // Alias no nulos para que TypeScript conserve el estrechamiento dentro de
  // los componentes y callbacks declarados en este ámbito.
  const currentUser = authUser;
  const currentDb = db;

  async function commit(next: Database, message: string) {
    if (savingRef.current) return false;
    savingRef.current = true;
    try {
      setSaving(true);
      const saved = await repository.save(next, currentDb);
      if (auth.currentUser?.uid !== currentUser.uid) return false;
      setDb(saved); setDialog(null); notify('success', message); return true;
    } catch (reason) {
      console.error('No se pudo guardar en Firebase:', reason);
      if (reason instanceof DataConflictError) {
        setDialog(null);
        try {
          const latest = await repository.loadForExport();
          if (auth.currentUser?.uid === currentUser.uid) setDb(latest);
          notify('warning', 'Se actualizó la información de otra sesión. Revisá los datos y repetí la operación si corresponde.', { title: 'Datos actualizados' });
        } catch { notify('error', reason.message, { title: 'Datos modificados' }); }
      } else notify('error', reason instanceof Error && reason.message.includes('límite de 499') ? reason.message : 'No se pudieron guardar los cambios. Revisá la conexión e intentá nuevamente.', { title: 'Error al guardar' });
      return false;
    } finally { savingRef.current = false; setSaving(false); }
  }

  const open = (item: Dialog) => setDialog(item);
  const close = () => { if (!savingRef.current) setDialog(null); };
  const courseName = (id: string) => currentDb.courses.find((course) => course.id === id)?.name || 'Curso';
  const getStudentName = (id: string) => studentName(currentDb.students.find((student) => student.id === id));
  const owner = (charge: Charge) => currentDb.enrollments.find((enrollment) => enrollment.id === charge.enrollmentId);

  async function deleteCourse(course: Course) {
    const enrollments = currentDb.enrollments.filter((item) => item.courseId === course.id);
    const enrollmentIds = new Set(enrollments.map((item) => item.id));
    const charges = currentDb.charges.filter((item) => enrollmentIds.has(item.enrollmentId));
    if (!confirm(`¿Eliminar “${course.name}”? También se eliminarán ${enrollments.length} inscripciones y ${charges.length} registros de pago asociados. Esta acción no se puede deshacer.`)) return;
    if (await commit({
      ...currentDb,
      courses: currentDb.courses.filter((item) => item.id !== course.id),
      enrollments: currentDb.enrollments.filter((item) => item.courseId !== course.id),
      charges: currentDb.charges.filter((item) => !enrollmentIds.has(item.enrollmentId)),
    }, 'Curso eliminado correctamente.')) nav('/cursos');
  }

  async function deleteStudent(student: Student) {
    if (savingRef.current) return;
    const enrollments = currentDb.enrollments.filter((item) => item.studentId === student.id);
    const enrollmentIds = new Set(enrollments.map((item) => item.id));
    if (!confirm(`¿Eliminar a ${studentName(student)} y todos sus registros de inscripción y cuotas? Esta acción no se puede deshacer.`)) return;
    if (await commit({
      ...currentDb,
      students: currentDb.students.filter((item) => item.id !== student.id),
      enrollments: currentDb.enrollments.filter((item) => item.studentId !== student.id),
      charges: currentDb.charges.filter((item) => !enrollmentIds.has(item.enrollmentId)),
    }, 'Alumno eliminado correctamente.')) nav('/alumnos');
  }

  function saveEnrollment(enrollment: Enrollment, registration?: Charge) {
    enrollment = { ...enrollment, referenceMonths: cooperadoraMonths(enrollment.referenceMonths) };
    const course = currentDb.courses.find((item) => item.id === enrollment.courseId);
    if (!course || (!course.active && !currentDb.enrollments.some(item => item.id === enrollment.id))) { notify('warning', 'El curso seleccionado ya no está disponible.'); return; }
    if (currentDb.enrollments.some(item => item.id !== enrollment.id && item.studentId === enrollment.studentId && item.courseId === enrollment.courseId && item.year === enrollment.year)) {
      notify('warning', 'Este alumno ya está inscripto en ese curso y ciclo.'); return;
    }
    const existingCharges = currentDb.charges.filter((charge) => charge.enrollmentId === enrollment.id && charge.kind !== 'registration');
    const existingRegistrations = currentDb.charges.filter(charge => charge.enrollmentId === enrollment.id && charge.kind === 'registration');
    if (new Set(existingCharges.map(charge => charge.period)).size !== existingCharges.length || existingRegistrations.length > 1) {
      notify('warning', 'Hay conceptos duplicados en esta inscripción. No se modificó ningún pago. Contactá al responsable del sistema.');
      return;
    }
    const selectedPeriods = new Set(enrollment.referenceMonths.map((month) => `${enrollment.year}-${String(month).padStart(2, '0')}`));
    const removedPaid = existingCharges.filter((charge) => !isSummerMonthlyCharge(charge) && !selectedPeriods.has(charge.period) && charge.paidAmount > 0);
    if (removedPaid.length) {
      notify('warning', `No se pueden quitar estos meses porque ya tienen pagos registrados: ${removedPaid.map((charge) => charge.label).join(', ')}. Conservá esos meses para mantener el historial.`);
      return;
    }
    const nextMonthlyCharges = enrollment.referenceMonths.map((month) => {
      const period = `${enrollment.year}-${String(month).padStart(2, '0')}`;
      const existing = existingCharges.find((charge) => charge.period === period);
      if (existing) {
        // Conserva los importes históricos de meses que ya tuvieron un pago.
        return existing.paidAmount > 0 ? existing : { ...existing, amount: enrollment.monthlyAmount };
      }
      return makeCharges(course, { ...enrollment, referenceMonths: [month] })[0];
    });
    const nextCharges = currentDb.charges.filter((charge) => charge.enrollmentId !== enrollment.id || isSummerMonthlyCharge(charge) || (charge.kind === 'registration' && !registration)).concat(nextMonthlyCharges, registration ? [registration] : []);
    const nextEnrollments = currentDb.enrollments.some((item) => item.id === enrollment.id)
      ? currentDb.enrollments.map((item) => item.id === enrollment.id ? enrollment : item)
      : [...currentDb.enrollments, enrollment];
    void commit({ ...currentDb, enrollments: nextEnrollments, charges: nextCharges }, 'Inscripción y meses de referencia guardados.');
  }

  function saveStudent(student: Student, enrollments?: Enrollment[], registrations?: Charge[]) {
    if (currentDb.students.some(item => item.id !== student.id && item.dni.replace(/\D/g, '') === student.dni.replace(/\D/g, ''))) {
      notify('warning', 'El DNI ya pertenece a otra ficha. Revisá el alumno antes de guardar.'); return;
    }
    const existingStudent = currentDb.students.find(item => item.id === student.id);
    // Al inscribir una ficha existente, no se reescriben sus datos personales.
    const students = existingStudent
      ? (enrollments?.length ? currentDb.students : currentDb.students.map(item => item.id === student.id ? student : item))
      : [...currentDb.students, student];
    if (!enrollments?.length) { void commit({ ...currentDb, students }, 'Alumno guardado correctamente.'); return; }
    if (!registrations || registrations.length !== enrollments.length) { notify('warning', 'Revisá los datos de inscripción de cada curso.'); return; }
    const keys = new Set<string>();
    for (const enrollment of enrollments) {
      const key = JSON.stringify([enrollment.courseId, enrollment.year]);
      if (enrollment.studentId !== student.id || keys.has(key) || currentDb.enrollments.some(item => item.studentId === student.id && item.courseId === enrollment.courseId && item.year === enrollment.year)) {
        notify('warning', 'Revisá los cursos: este alumno ya tiene una inscripción en uno de ellos.'); return;
      }
      keys.add(key);
    }
    const courses = enrollments.map(enrollment => currentDb.courses.find(item => item.id === enrollment.courseId && item.active));
    if (courses.some(course => !course)) { notify('warning', 'Uno de los cursos seleccionados ya no está disponible.'); return; }
    const monthlyCharges = enrollments.flatMap((enrollment, index) => makeCharges(courses[index]!, enrollment));
    void commit({ ...currentDb, students, enrollments: [...currentDb.enrollments, ...enrollments], charges: [...currentDb.charges, ...monthlyCharges, ...registrations] }, 'Alumno inscripto correctamente en todos los cursos seleccionados.');
  }

  function ChargeTable({ charges }: { charges: Charge[] }) {
    const sorted = charges.slice().sort((a, b) => b.period.localeCompare(a.period));
    return <div className="table-wrap"><table className="responsive-records charges-records" role="table">
      <thead role="rowgroup"><tr role="row"><th scope="col">Alumno</th><th scope="col">Curso</th><th scope="col">Concepto / mes</th><th scope="col">Total</th><th scope="col">Pagado / forma de pago</th><th scope="col">Saldo</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
      <tbody role="rowgroup">{sorted.map((charge) => {
        const enrollment = owner(charge);
        if (!enrollment) return null;
        const paid = paidFor(currentDb, charge.id);
        const student = currentDb.students.find((item) => item.id === enrollment.studentId);
        return <tr role="row" key={charge.id}>
          <td role="cell" data-label="Alumno" className="record-title"><b>{studentName(student)}</b><small>DNI {student?.dni || '—'}</small></td>
          <td role="cell" data-label="Curso" className="record-wide">{courseName(enrollment.courseId)}</td><td role="cell" data-label="Concepto / mes" className="record-wide">{charge.label || monthLabel(charge.period)}{charge.kind === 'registration' && <small>{monthLabel(charge.period)}</small>}{isSummerMonthlyCharge(charge) && <small>{charge.paidAmount > 0 ? 'Registro anterior a la corrección' : 'Cuota anterior · revisar en Configuración'}</small>}</td>
          <td role="cell" data-label="Total">{money(charge.amount)}</td><td role="cell" data-label="Pagado / forma de pago" className="record-wide">{money(paid)}{paid > 0 && <small style={{ whiteSpace: 'normal', maxWidth: 200 }}>{paymentMethodDescription(charge)}</small>}</td><td role="cell" data-label="Saldo">{money(Math.max(0, charge.amount - paid))}</td>
          <td role="cell" data-label="Estado"><Pill value={status(currentDb, charge)} /></td>
          <td role="cell" data-label="Acciones" className="record-actions"><button className="table-action" onClick={() => open({ kind: 'charge', charge })}><Edit3 size={14} /> Actualizar</button></td>
        </tr>;
      })}</tbody>
    </table>{!charges.length && <Empty text="Todavía no hay registros de pagos. Inscribí alumnos para comenzar a llevar el seguimiento." />}</div>;
  }

  function Courses() {
    const [query, setQuery] = [coursesQuery, setCoursesQuery] as const;
    const [filter, setFilter] = [coursesFilter, setCoursesFilter] as const;
    const filtered = currentDb.courses.filter((course) => match(query, course.name, course.teacher, course.area)
      && (filter === 'all' || course.active === (filter === 'active'))).sort((a, b) => a.name.localeCompare(b.name));
    return <>
      <Heading title="Cursos" sub="Administrá las capacitaciones, sus períodos y los meses que se tomarán como referencia." action="Nuevo curso" onAction={() => open({ kind: 'course' })} />
      <div className="toolbar"><SearchBox value={query} onChange={setQuery} placeholder="Buscar por curso, área o docente…" /><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">Todos los estados</option><option value="active">Activos</option><option value="archived">Archivados</option></select></div>
      {filtered.length ? <div className="course-grid">{filtered.map((course) => {
        const result = balance(currentDb, courseCharges(currentDb, course.id));
        const students = currentDb.enrollments.filter((enrollment) => enrollment.courseId === course.id && enrollment.active).length;
        return <article className="panel course-card" key={course.id}>
          <div className="card-top"><div className="course-icon"><GraduationCap /></div><Pill value={course.active ? 'Activo' : 'Archivado'} /></div>
          <small className="eyebrow">{course.area} · {course.year}</small><h2>{course.name}</h2>
          <p className="muted">{course.period} · {course.hours ? `${course.hours} horas cátedra` : 'Duración a definir'}</p>
          <div className="course-meta"><span><Users size={15} /> {students} alumnos</span><span><CalendarDays size={15} /> {course.referenceMonths.length ? `${course.referenceMonths.length} meses configurados` : 'Meses sin definir'}</span></div>
          <div className="card-finance"><span>Avance de pagos</span><b>{result.rate.toFixed(1)}%</b></div><Progress value={result.rate} />
          <div className="finance-pair"><div><small>Pagado</small><b>{money(result.paid)}</b></div><div><small>Pendiente</small><b>{money(result.pending)}</b></div></div>
          <button className="primary full" onClick={() => nav(`/cursos/${course.id}`)}>Administrar curso <ArrowUpRight size={16} /></button>
        </article>;
      })}</div> : <div className="panel"><Empty text="No hay cursos que coincidan con la búsqueda." action="Agregar curso" onAction={() => open({ kind: 'course' })} /></div>}
    </>;
  }

  function CourseDetail() {
    const id = courseRoute?.params.id;
    const course = currentDb.courses.find((item) => item.id === id);
    if (!course) return <Empty text="No encontramos el curso solicitado." action="Volver a cursos" onAction={() => nav('/cursos')} />;
    const result = balance(currentDb, courseCharges(currentDb, course.id));
    const enrollments = currentDb.enrollments.filter((item) => item.courseId === course.id);
    return <>
      <button className="back" onClick={() => nav('/cursos')}><ArrowLeft size={16} /> Volver a cursos</button>
      <Heading title={course.name} sub={`${course.area} · ${course.period} · Ciclo ${course.year}`} action={course.active ? 'Inscribir alumno' : undefined} onAction={() => open({ kind: 'enrollment', courseId: course.id })} />
      <div className="toolbar">{course.active && <button onClick={() => open({ kind: 'student', courseId: course.id })}><Plus size={15} /> Nuevo alumno en este curso</button>}<button onClick={() => open({ kind: 'course', item: course })}><Edit3 size={15} /> Editar curso</button><button onClick={() => void commit({ ...currentDb, courses: currentDb.courses.map((item) => item.id === course.id ? { ...item, active: !item.active } : item) }, 'Estado del curso actualizado.')}><Archive size={15} />{course.active ? 'Archivar' : 'Reactivar'}</button><button className="danger-button" onClick={() => deleteCourse(course)}><Trash2 size={15} /> Eliminar curso</button><Pill value={course.active ? 'Activo' : 'Archivado'} /></div>
      <div className="panel section"><div className="course-facts"><div><small>Horas cátedra</small><b>{course.hours || 'A definir'}</b></div><div><small>Período</small><b>{course.period}</b></div><div><small>Cuota mensual sugerida</small><b>{money(course.monthlyAmount)}</b></div><div><small>Docente</small><b>{course.teacher || 'A definir'}</b></div></div><div className="divider-line" /><div className="reference-months"><small>Meses de referencia configurados</small><b>{course.referenceMonths.length ? monthsLabel(course.referenceMonths) : 'Todavía no se seleccionaron meses'}</b></div><div className="divider-line" /><BalanceLine {...result} /></div>
      <div className="panel section"><div className="section-head"><div><h2>Alumnos inscriptos</h2><p>Personas vinculadas a esta capacitación.</p></div>{course.active && <button onClick={() => open({ kind: 'enrollment', courseId: course.id })}><Plus size={15} /> Inscribir alumno</button>}</div>
        {enrollments.length ? <div className="table-wrap"><table className="responsive-records course-enrollments-records" role="table"><thead role="rowgroup"><tr role="row"><th scope="col">Alumno</th><th scope="col">DNI</th><th scope="col">Meses</th><th scope="col">Importe mensual</th><th scope="col">Pagado</th><th scope="col">Pendiente</th><th scope="col">Acciones</th></tr></thead><tbody role="rowgroup">{enrollments.map((enrollment) => {
          const charges = enrollmentCharges(currentDb, enrollment.id); const b = balance(currentDb, charges); const student = currentDb.students.find((item) => item.id === enrollment.studentId);
          return <tr role="row" key={enrollment.id}><td role="cell" data-label="Alumno" className="record-title"><b>{studentName(student)}</b></td><td role="cell" data-label="DNI">{student?.dni || '—'}</td><td role="cell" data-label="Meses">{enrollment.referenceMonths.length}</td><td role="cell" data-label="Importe mensual">{money(enrollment.monthlyAmount)}</td><td role="cell" data-label="Pagado">{money(b.paid)}</td><td role="cell" data-label="Pendiente">{money(b.pending)}</td><td role="cell" data-label="Acciones" className="record-actions"><div className="table-actions"><button onClick={() => open({ kind: 'enrollment', item: enrollment })}><Edit3 size={13} /> Meses</button><button onClick={() => nav(`/alumnos/${enrollment.studentId}`)}>Ficha <ArrowUpRight size={14} /></button></div></td></tr>;
        })}</tbody></table></div> : <Empty text="Todavía no hay alumnos inscriptos en este curso." action={course.active ? "Inscribir primer alumno" : undefined} onAction={() => open({ kind: 'enrollment', courseId: course.id })} />}
      </div>
      <div className="panel section"><div className="section-head"><div><h2>Seguimiento mensual</h2><p>Marcá manualmente los meses pagados o los pagos parciales.</p></div></div>{ChargeTable({ charges: courseCharges(currentDb, course.id) })}</div>
    </>;
  }

  function Students() {
    const [query, setQuery] = [studentsQuery, setStudentsQuery] as const;
    async function exportExcel() {
      if (exportingRef.current) return;
      exportingRef.current = true;
      setExporting(true);
      try {
        const [{ downloadStudentWorkbook }, latest] = await Promise.all([
          import('./services/studentExcel'),
          repository.loadForExport(),
        ]);
        if (auth.currentUser?.uid !== currentUser.uid) return;
        await downloadStudentWorkbook(latest);
        notify('success', 'Se inició la descarga del Excel de todos los alumnos.', { title: 'Informe de Tesorería preparado' });
      } catch (error) {
        console.error('No se pudo exportar el Excel:', error);
        notify('error', 'No se pudo generar el Excel. Revisá la conexión e intentá nuevamente.');
      } finally {
        exportingRef.current = false;
        setExporting(false);
      }
    }
    const filtered = currentDb.students.filter((student) => match(query, student.firstName, student.lastName, student.dni, student.phone)).sort((a, b) => studentName(a).localeCompare(studentName(b)));
    return <section className="students-view">
      <Heading title="Alumnos" sub="Cargá las fichas personales y vinculá cada persona con uno o más cursos." action="Nuevo alumno" onAction={() => open({ kind: 'student' })} />
      <div className="toolbar students-toolbar">
        <SearchBox value={query} onChange={setQuery} placeholder="Buscar por nombre, apellido, DNI o teléfono…" />
        <button type="button" className="primary students-export" disabled={exporting || saving} onClick={() => void exportExcel()} title="Descargar todos los alumnos, sin aplicar el filtro de búsqueda"><Download size={16} /> {exporting ? 'Preparando Excel…' : 'Descargar Excel completo'}</button>
      </div>
      <div className="panel table-wrap students-table-wrap">
        {filtered.length ? <table className="students-table" role="table">
          <thead role="rowgroup"><tr role="row"><th scope="col">Nombre y apellido</th><th scope="col">DNI</th><th scope="col">Teléfono</th><th scope="col">Cursos</th><th scope="col">Saldo pendiente</th><th scope="col">Acciones</th></tr></thead>
          <tbody role="rowgroup">{filtered.map(student => {
            const enrolledCourses = currentDb.enrollments.filter(item => item.studentId === student.id && item.active).map(item => courseName(item.courseId));
            const pending = balance(currentDb, studentCharges(currentDb, student.id)).pending;
            return <tr key={student.id} role="row">
              <td className="students-name" role="cell"><b>{studentName(student)}</b></td>
              <td data-label="DNI" role="cell">{student.dni || '—'}</td>
              <td data-label="Teléfono" role="cell">{student.phone || '—'}</td>
              <td data-label="Cursos" className="students-courses" role="cell">{enrolledCourses.length ? enrolledCourses.join(' · ') : 'Sin curso'}</td>
              <td data-label="Saldo pendiente" className="students-balance" role="cell"><b className={pending > 0 ? 'students-pending' : undefined}>{money(pending)}</b></td>
              <td className="students-actions" role="cell"><div className="table-actions student-table-actions">
                <button onClick={() => nav(`/alumnos/${student.id}`)}>Ver ficha <ArrowUpRight size={14} /></button>
                <button type="button" className="danger-button" disabled={saving} aria-label={`Eliminar a ${studentName(student)}`} onClick={() => void deleteStudent(student)}><Trash2 size={14} /> Eliminar</button>
              </div></td>
            </tr>;
          })}</tbody>
        </table> : <Empty text={currentDb.students.length ? 'No hay alumnos que coincidan con la búsqueda.' : 'Todavía no hay alumnos cargados. Podés comenzar agregando la primera ficha.'} action="Agregar primer alumno" onAction={() => open({ kind: 'student' })} />}
      </div>
    </section>;
  }

  function StudentDetail() {
    const id = studentRoute?.params.id;
    const student = currentDb.students.find((item) => item.id === id);
    if (!student) return <Empty text="No encontramos al alumno solicitado." action="Volver a alumnos" onAction={() => nav('/alumnos')} />;
    const result = balance(currentDb, studentCharges(currentDb, student.id));
    const enrollments = currentDb.enrollments.filter((item) => item.studentId === student.id);
    return <>
      <button className="back" onClick={() => nav('/alumnos')}><ArrowLeft size={16} /> Volver a alumnos</button>
      <Heading title={studentName(student)} sub={`Ficha de alumno · DNI ${student.dni}`} action="Inscribir en curso" onAction={() => open({ kind: 'enrollment', studentId: student.id })} />
      <div className="panel section"><div className="section-head"><div><h2>Información personal</h2><p>Datos de identificación y contacto.</p></div><div className="inline-actions"><button onClick={() => open({ kind: 'student', item: student })}><Edit3 size={15} /> Editar ficha</button><button className="danger-button" onClick={() => deleteStudent(student)}><Trash2 size={15} /> Eliminar alumno</button></div></div>
        <div className="details"><div><small>Nombre</small><b>{student.firstName}</b></div><div><small>Apellido</small><b>{student.lastName}</b></div><div><small>DNI</small><b>{student.dni}</b></div><div><small>Teléfono</small><b><Phone size={14} /> {student.phone}</b></div></div>
      </div>
      <div className="panel section"><h2>Resumen de pagos</h2><BalanceLine {...result} /></div>
      <div className="panel section"><div className="section-head"><div><h2>Cursos inscriptos</h2><p>Meses de referencia y arancel definido para este alumno.</p></div><button onClick={() => open({ kind: 'enrollment', studentId: student.id })}><Plus size={15} /> Nueva inscripción</button></div>
        {enrollments.length ? enrollments.map((enrollment) => <div className="course-row" key={enrollment.id}><div className="course-icon"><GraduationCap /></div><div className="course-row-main"><b>{courseName(enrollment.courseId)}</b><small>{monthsLabel(enrollment.referenceMonths) || 'Meses sin definir'} · {money(enrollment.monthlyAmount)} por mes</small></div><div className="inline-actions"><button onClick={() => open({ kind: 'enrollment', item: enrollment })}><Edit3 size={14} /> Editar meses</button><button onClick={() => nav(`/cursos/${enrollment.courseId}`)}>Ver curso</button></div></div>) : <Empty text="Este alumno todavía no tiene inscripciones." action="Inscribir en curso" onAction={() => open({ kind: 'enrollment', studentId: student.id })} />}
      </div>
      <div className="panel section"><h2>Inscripción y cuotas</h2>{ChargeTable({ charges: studentCharges(currentDb, student.id) })}</div>
    </>;
  }

  function Enrollments() {
    const [query, setQuery] = [enrollmentsQuery, setEnrollmentsQuery] as const;
    const filtered = currentDb.enrollments.filter((enrollment) => match(query, getStudentName(enrollment.studentId), courseName(enrollment.courseId)));
    return <>
      <Heading title="Inscripciones" sub="Consultá qué alumnos están vinculados con cada capacitación." action="Nueva inscripción" onAction={() => open({ kind: 'enrollment' })} />
      <div className="toolbar"><SearchBox value={query} onChange={setQuery} placeholder="Buscar alumno o curso…" /></div>
      <div className="panel table-wrap">{filtered.length ? <table className="responsive-records enrollment-records" role="table"><thead role="rowgroup"><tr role="row"><th scope="col">Alumno</th><th scope="col">DNI</th><th scope="col">Curso</th><th scope="col">Meses de referencia</th><th scope="col">Importe mensual</th><th scope="col">Pago de inscripción</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead><tbody role="rowgroup">{filtered.map((enrollment) => {
        const student = currentDb.students.find((item) => item.id === enrollment.studentId);
        return <tr role="row" key={enrollment.id}><td role="cell" data-label="Alumno" className="record-title"><b>{studentName(student)}</b></td><td role="cell" data-label="DNI">{student?.dni || '—'}</td><td role="cell" data-label="Curso" className="record-wide">{courseName(enrollment.courseId)}</td><td role="cell" data-label="Meses de referencia" className="record-wide">{monthsLabel(enrollment.referenceMonths) || '—'}</td><td role="cell" data-label="Importe mensual">{money(enrollment.monthlyAmount)}</td><td role="cell" data-label="Pago de inscripción" className="record-wide">{(() => { const fee = currentDb.charges.find(c => c.enrollmentId === enrollment.id && c.kind === 'registration'); return fee ? <><Pill value={status(currentDb, fee)} /><small>{money(fee.paidAmount)} / {money(fee.amount)}</small>{fee.paidAmount > 0 && <small style={{ whiteSpace: 'normal', maxWidth: 200 }}>{paymentMethodDescription(fee)}</small>}<button className="small" onClick={() => open({ kind: 'charge', charge: fee })}>Actualizar</button></> : <button className="small" onClick={() => open({ kind: 'enrollment', item: enrollment })}>Registrar inscripción</button>; })()}</td><td role="cell" data-label="Estado"><Pill value={enrollment.active ? 'Activo' : 'Inactivo'} /></td><td role="cell" data-label="Acciones" className="record-actions"><button onClick={() => nav(`/alumnos/${enrollment.studentId}`)}>Ver alumno <ArrowUpRight size={14} /></button></td></tr>;
      })}</tbody></table> : <Empty text="Todavía no hay inscripciones registradas." action="Crear primera inscripción" onAction={() => open({ kind: 'enrollment' })} />}</div>
    </>;
  }

  function ChargesPage({ debts = false }: { debts?: boolean }) {
    const [query, setQuery] = [chargesQuery, setChargesQuery] as const;
    const [filter, setFilter] = debts ? [debtsFilter, setDebtsFilter] as const : [chargesFilter, setChargesFilter] as const;
    const [concept, setConcept] = [chargesConcept, setChargesConcept] as const;
    const [courseId, setCourseId] = [chargesCourse, setChargesCourse] as const;
    const [method, setMethod] = [chargesMethod, setChargesMethod] as const;
    const charges = currentDb.charges.filter((charge) => {
      const enrollment = owner(charge); if (!enrollment) return false;
      const currentStatus = status(currentDb, charge); const pending = round(charge.amount - paidFor(currentDb, charge.id)) > 0;
      return match(query, getStudentName(enrollment.studentId), courseName(enrollment.courseId), charge.label)
        && (!courseId || enrollment.courseId === courseId)
        && (method === 'all' || paymentBreakdownOf(charge)[method] > 0)
        && (filter === 'Todas' || (filter === 'Pendientes' ? pending : currentStatus === filter))
        && (!debts || pending) && (concept === 'all' || (concept === 'registration' ? charge.kind === 'registration' : charge.kind !== 'registration'));
    });
    const result = balance(currentDb, charges);
    const methods = sumPaymentBreakdown(charges);
    return <>
      <Heading title={debts ? 'Pagos pendientes' : 'Estado de cuotas'} sub={debts ? 'Identificá las inscripciones y cuotas que todavía no fueron abonadas o están incompletas.' : 'Consultá y actualizá manualmente inscripciones y cuotas.'} />
      <div className="metrics compact-metrics"><Metric label="Total previsto" value={money(result.total)} icon={<FileText />} /><Metric label="Pagado" value={money(result.paid)} icon={<Wallet />} /><Metric label="Pendiente" value={money(result.pending)} icon={<Clock />} /></div>
      <div className="panel section"><h2>Importes pagados por forma de pago</h2><div className="details"><div><small>Efectivo</small><b>{money(methods.cash)}</b></div><div><small>Transferencia</small><b>{money(methods.transfer)}</b></div><div><small>Sin especificar (histórico)</small><b>{money(methods.unspecified)}</b></div></div></div>
      <div className="toolbar filters-toolbar"><SearchBox value={query} onChange={setQuery} placeholder="Buscar alumno, curso o mes…" /><select value={courseId} onChange={(event) => setCourseId(event.target.value)}><option value="">Todos los cursos</option>{currentDb.courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}</select><select aria-label="Concepto" value={concept} onChange={e => setConcept(e.target.value)}><option value="all">Todos los conceptos</option><option value="registration">Inscripciones</option><option value="monthly">Cuotas mensuales</option></select><select aria-label="Forma de pago" value={method} onChange={e => setMethod(e.target.value as typeof method)}><option value="all">Todas las formas de pago</option><option value="cash">Efectivo</option><option value="transfer">Transferencia</option><option value="unspecified">Sin especificar</option></select><select value={filter} onChange={(event) => setFilter(event.target.value)}>{['Todas', 'Pendientes', 'Impaga', 'Pago parcial', 'Pagada', 'Sin importe'].map((item) => <option key={item}>{item}</option>)}</select></div>
      <div className="panel">{ChargeTable({ charges: charges })}</div>
    </>;
  }

  function Finances() {
    const [year, setYear] = [financeYear, setFinanceYear] as const;
    const [month, setMonth] = [financeMonth, setFinanceMonth] as const;
    const [courseId, setCourseId] = [financeCourse, setFinanceCourse] as const;
    const years = [...new Set([...currentDb.courses.map(course => course.year), ...currentDb.enrollments.map(enrollment => enrollment.year)])].sort((a,b) => b-a);
    const cycleCourses = new Set(currentDb.enrollments.filter(e => e.year === Number(year)).map(e => e.courseId));
    const courses = currentDb.courses.filter(course => (!year || course.year === Number(year) || cycleCourses.has(course.id)) && (!courseId || course.id === courseId));
    const all = currentDb.charges.filter((charge) => {
      const enrollment = owner(charge);
      return enrollment && (!year || enrollment.year === Number(year)) && courses.some((course) => course.id === enrollment.courseId) && (!month || charge.period === month);
    });
    const result = balance(currentDb, all);
    const methods = sumPaymentBreakdown(all);
    return <>
      <Heading title="Balances" sub="Control individual por curso y consolidado general de los importes registrados." />
      <div className="toolbar"><select value={year} onChange={(event) => setYear(event.target.value)}><option value="">Todos los ciclos</option>{years.map((item) => <option key={item}>{item}</option>)}</select><select value={courseId} onChange={(event) => setCourseId(event.target.value)}><option value="">Todos los cursos</option>{currentDb.courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}</select><label className="filter-label">Mes <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label><button onClick={() => { setYear(''); setMonth(''); setCourseId(''); }}>Limpiar filtros</button></div>
      <div className="metrics"><Metric label="Total previsto" value={money(result.total)} icon={<FileText />} /><Metric label="Total pagado" value={money(result.paid)} icon={<Wallet />} /><Metric label="Saldo pendiente" value={money(result.pending)} icon={<Clock />} /><Metric label="Porcentaje pagado" value={`${result.rate.toFixed(1)}%`} icon={<ChartPie />} /></div>
      <div className="panel section"><h2>Importes pagados por forma de pago</h2><div className="details"><div><small>Efectivo</small><b>{money(methods.cash)}</b></div><div><small>Transferencia</small><b>{money(methods.transfer)}</b></div><div><small>Sin especificar (histórico)</small><b>{money(methods.unspecified)}</b></div></div></div>
      <div className="panel section"><h2>Balance general</h2><p>Porcentaje del importe previsto que ya fue marcado como pagado.</p><BalanceLine {...result} /><div className="form-grid"><div><h2>Inscripciones</h2><BalanceLine {...balance(currentDb, all.filter(c => c.kind === 'registration'))} /></div><div><h2>Cuotas mensuales</h2><BalanceLine {...balance(currentDb, all.filter(c => c.kind !== 'registration'))} /></div></div></div>
      <div className="panel section"><div className="section-head"><div><h2>Balance por curso</h2><p>Comparación individual de cada capacitación.</p></div></div>
        {courses.length ? <div className="table-wrap"><table className="responsive-records balance-records" role="table"><thead role="rowgroup"><tr role="row"><th scope="col">Curso</th><th scope="col">Previsto</th><th scope="col">Pagado</th><th scope="col">Inscripciones pagadas</th><th scope="col">Cuotas pagadas</th><th scope="col">Pendiente</th><th scope="col">Avance</th><th scope="col">Alumnos</th></tr></thead><tbody role="rowgroup">{courses.map((course) => {
          const current = balance(currentDb, all.filter((charge) => owner(charge)?.courseId === course.id));
          const studentCount = new Set(currentDb.enrollments.filter(enrollment => enrollment.courseId === course.id && enrollment.active && (!year || enrollment.year === Number(year))).map(e => e.studentId)).size;
          return <tr role="row" key={course.id}><td role="cell" data-label="Curso" className="record-title"><b>{course.name}</b></td><td role="cell" data-label="Previsto">{money(current.total)}</td><td role="cell" data-label="Pagado">{money(current.paid)}</td><td role="cell" data-label="Inscripciones pagadas">{money(balance(currentDb, all.filter(c => owner(c)?.courseId === course.id && c.kind === 'registration')).paid)}</td><td role="cell" data-label="Cuotas pagadas">{money(balance(currentDb, all.filter(c => owner(c)?.courseId === course.id && c.kind !== 'registration')).paid)}</td><td role="cell" data-label="Pendiente">{money(current.pending)}</td><td role="cell" data-label="Avance"><div className="progress-cell"><Progress value={current.rate} /><small>{current.rate.toFixed(1)}% pagado</small></div></td><td role="cell" data-label="Alumnos">{studentCount}</td></tr>;
        })}</tbody></table></div> : <Empty text="No hay cursos para los filtros seleccionados." />}
      </div>
      <div className="panel section"><h2>Comparativa visual</h2>{courses.length && all.length ? (() => {
        const data = courses.map(course => ({ id: course.id, name: course.name, ...balance(currentDb, all.filter(charge => owner(charge)?.courseId === course.id)) }));
        const maximum = Math.max(1, ...data.map(course => course.total));
        return <div className="finance-chart-list">
          <div className="dashboard-chart-legend"><span><i className="legend-paid" /> Pagado</span><span><i className="legend-pending" /> Pendiente</span></div>
          {data.map(course => <div className="finance-chart-row" key={course.id}>
            <b>{course.name}</b>
            <div className="finance-chart-track" aria-hidden="true"><span style={{ width: `${course.paid / maximum * 100}%` }} /><span style={{ width: `${course.pending / maximum * 100}%` }} /></div>
            <div className="finance-chart-values"><span>Pagado <b>{money(course.paid)}</b></span><span>Pendiente <b>{money(course.pending)}</b></span></div>
          </div>)}
        </div>;
      })() : <Empty text="La comparativa se mostrará cuando haya importes registrados." />}</div>
    </>;
  }

  function download(name: string, content: string, type: string) {
    try { downloadFile(name, content, type); notify('success', 'Se inició la descarga del archivo.', { title: 'Respaldo preparado' }); }
    catch { notify('error', 'No se pudo preparar el archivo.'); }
  }

  function csv(name: string, rows: (string | number)[][]) {
    try { csvFile(name, rows); notify('success', 'Se inició la descarga del reporte.', { title: 'Reporte preparado' }); }
    catch { notify('error', 'No se pudo preparar el reporte.'); }
  }

  function Reports() {
    return <>
      <Heading title="Reportes" sub="Descargá la información cargada para conservar registros y compartir balances." />
      <div className="course-grid">
        <article className="panel course-card report-card"><div className="course-icon"><Users /></div><h2>Listado de alumnos</h2><p>Nombre, apellido, DNI, teléfono y cursos vinculados.</p><button className="primary full" onClick={() => csv('cecla-alumnos.csv', [['Nombre', 'Apellido', 'DNI', 'Teléfono', 'Cursos'], ...currentDb.students.map((student) => [student.firstName, student.lastName, student.dni, student.phone, currentDb.enrollments.filter((item) => item.studentId === student.id).map((item) => courseName(item.courseId)).join(', ')])])}><Download size={16} /> Descargar CSV</button></article>
        <article className="panel course-card report-card"><div className="course-icon"><CalendarDays /></div><h2>Inscripción y cuotas</h2><p>Importes previstos, pagos parciales y saldos por alumno.</p><button className="primary full" onClick={() => csv('cecla-inscripciones-y-cuotas.csv', [['Alumno', 'DNI', 'Curso', 'Concepto', 'Período', 'Importe', 'Pagado', 'Saldo', 'Estado', 'Forma de pago', 'Efectivo', 'Transferencia', 'Sin especificar'], ...currentDb.charges.map((charge) => { const enrollment = owner(charge); const student = currentDb.students.find((item) => item.id === enrollment?.studentId); const paid = paidFor(currentDb, charge.id); return [studentName(student), student?.dni || '', enrollment ? courseName(enrollment.courseId) : '', charge.label, charge.period, charge.amount, paid, round(charge.amount - paid), status(currentDb, charge), paymentMethodLabel(charge), paymentBreakdownOf(charge).cash, paymentBreakdownOf(charge).transfer, paymentBreakdownOf(charge).unspecified]; })])}><Download size={16} /> Descargar CSV</button></article>
        <article className="panel course-card report-card"><div className="course-icon"><BookOpen /></div><h2>Balance por curso</h2><p>Resumen individual de cada capacitación.</p><button className="primary full" onClick={() => csv('cecla-balance-cursos.csv', [['Curso', 'Alumnos', 'Total previsto', 'Pagado', 'Inscripciones pagadas', 'Cuotas pagadas', 'Pendiente', 'Porcentaje pagado'], ...currentDb.courses.map((course) => { const current = balance(currentDb, courseCharges(currentDb, course.id)); return [course.name, currentDb.enrollments.filter((item) => item.courseId === course.id).length, current.total, current.paid, balance(currentDb, courseCharges(currentDb, course.id).filter(c => c.kind === 'registration')).paid, balance(currentDb, courseCharges(currentDb, course.id).filter(c => c.kind !== 'registration')).paid, current.pending, current.rate.toFixed(2) + '%']; })])}><Download size={16} /> Descargar CSV</button></article>
        <article className="panel course-card report-card"><div className="course-icon"><ChartPie /></div><h2>Balance general</h2><p>Totales consolidados de todos los cursos.</p><button className="primary full" onClick={() => { const current = balance(currentDb, currentDb.charges); csv('cecla-balance-general.csv', [['Concepto', 'Importe'], ['Total previsto', current.total], ['Total pagado', current.paid], ['Inscripciones pagadas', balance(currentDb, currentDb.charges.filter(c => c.kind === 'registration')).paid], ['Cuotas pagadas', balance(currentDb, currentDb.charges.filter(c => c.kind !== 'registration')).paid], ['Pendiente', current.pending], ['Porcentaje pagado', current.rate.toFixed(2) + '%']]); }}><Download size={16} /> Descargar CSV</button></article>
      </div>
    </>;
  }

  async function cleanSummerFees() {
    if (savingRef.current) return;
    const cleanup = summerCleanup(currentDb);
    if (!cleanup.unpaid.length && !cleanup.enrollments.length && !cleanup.courses.length) return;
    if (!confirm(`Se quitarán ${cleanup.unpaid.length} cuotas de enero/febrero sin pagos y se ajustarán ${cleanup.courses.length} cursos y ${cleanup.enrollments.length} inscripciones. Se conservarán todas las inscripciones y las cuotas con pagos registrados. ¿Continuar? Antes de confirmar, descargá un respaldo.`)) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const next = await repository.cleanSummerFees(currentDb);
      setDb(next);
      notify('success', 'Cooperadora actualizada. Las inscripciones y los pagos anteriores se conservaron.');
    } catch (error) {
      console.error(error);
      notify('error', error instanceof Error ? error.message : 'No se pudo completar la limpieza. Recargá e intentá nuevamente.');
    } finally { savingRef.current = false; setSaving(false); }
  }

  function Config() {
    const cleanup = summerCleanup(currentDb);
    return <>
      <Heading title="Configuración" sub="Conexión, respaldo y criterios de administración del sistema." />
      <div className="panel section settings-card"><div className="settings-heading"><div className="settings-icon"><ShieldCheck /></div><div><h2>Conexión con Firebase</h2><p>La información se guarda en Cloud Firestore en el proyecto institucional.</p></div><Pill value="Conectado" /></div>
        <div className="settings-details"><div><small>Proyecto</small><b>gestioncecla-5c5af</b></div><div><small>Autenticación</small><b>Correo y contraseña</b></div><div><small>Base de datos</small><b>Cloud Firestore</b></div><div><small>Cuenta activa</small><b>{currentUser.email || 'Administración'}</b></div></div>
        <div className="settings-actions"><button onClick={() => download('cecla-gestion-respaldo.json', JSON.stringify(currentDb, null, 2), 'application/json')}><Download size={16} /> Descargar respaldo de datos</button><button className="danger-button" onClick={() => void logout()}><LogOut size={16} /> Cerrar sesión</button></div>
      </div>
      <div className="panel section"><h2>Cómo se registran los pagos</h2><p>El sistema no cobra ni procesa dinero. Los pagos de inscripción y de cuotas se registran manualmente. La inscripción se sugiere en $10.000 por alumno y curso, por única vez, y se puede ajustar al inscribir.</p><div className="status-guide"><div><Pill value="Impaga" /><span>No se registró ningún pago para ese concepto.</span></div><div><Pill value="Pago parcial" /><span>Se ingresó un importe menor al total del concepto.</span></div><div><Pill value="Pagada" /><span>Se registró el importe total del concepto.</span></div></div></div>
      <div className="panel section"><h2>Cooperadora · marzo a diciembre</h2><p>Enero y febrero no generan cuotas nuevas. La inscripción única es de $10.000 por defecto; puede registrarse sin cuotas mensuales.</p><div className="hint">{cleanup.unpaid.length} cuotas de enero/febrero sin pagos · {cleanup.preserved.length} cuotas con pagos o importes a conservar · {cleanup.courses.length} cursos y {cleanup.enrollments.length} inscripciones por ajustar.</div><p>Para corregir registros anteriores, descargá un respaldo y aplicá esta limpieza. Se conservan íntegramente los pagos previos, incluso parciales, que pueden seguir apareciendo en los balances.</p><div className="settings-actions"><button disabled={saving || (!cleanup.unpaid.length && !cleanup.courses.length && !cleanup.enrollments.length)} onClick={() => void cleanSummerFees()}><RefreshCw size={16} /> Quitar cuotas impagas de enero y febrero</button></div></div>
    </>;
  }

  return <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
    <ScrollToTop />
    <aside className={`sidebar ${menu ? 'open' : ''} ${sidebarCollapsed ? 'collapsed' : ''}`}>
      <div className="brand"><img src="/cecla-logo.webp" alt="Logo CECLA N.º 111" /><div><b>CECLA Gestión</b><small>ADMINISTRACIÓN</small></div><button className="mobile-close icon" onClick={() => setMenu(false)} aria-label="Cerrar menú"><X /></button></div>
      <div className="nav-label">MENÚ PRINCIPAL</div>
      <nav>{links.map((link) => <div key={link.to}>{link.section && <div className="nav-section-label">{link.section}</div>}<NavLink end={link.to === '/'} to={link.to} title={link.label} aria-label={link.label} onClick={() => setMenu(false)}><link.icon size={18} /><span>{link.label}</span></NavLink></div>)}</nav>
      <div className="sidebar-bottom"><div className="avatar"><ShieldCheck size={17} /></div><div className="sidebar-user"><b>Administración</b><small>{currentUser.email}</small></div></div>
    </aside>
    {menu && <button className="scrim" aria-label="Cerrar menú" onClick={() => setMenu(false)} />}
    <main className="main-shell">
      <header className="topbar">
        <button
          className="menu-button icon"
          onClick={() => {
            if (window.matchMedia('(max-width: 760px)').matches) setMenu(true);
            else setSidebarCollapsed((value) => !value);
          }}
          aria-label="Abrir o cerrar menú de navegación"
          title={sidebarCollapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'}
        >
          <span className="desktop-menu-icon">{sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</span>
          <span className="mobile-menu-icon"><Menu /></span>
        </button>
        <div className="header-identity"><img src="/cecla-logo.webp" alt="" /><div className="header-identity-copy"><b className="header-title-desktop">Centro de Capacitación Laboral N.º 111</b><b className="header-title-mobile">CECLA Gestión</b><small>Las Parejas · Santa Fe</small></div></div>
        <div className="topbar-right">
          {!appInstalled && <button className="install-topbar" onClick={() => void handleInstallApp()} title="Instalar CECLA Gestión" aria-label="Instalar CECLA Gestión"><Download size={16} /><span>Instalar</span></button>}
          <button className="icon logout-icon" onClick={() => void logout()} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={18} /></button>
        </div>
      </header>
      <div className="content">
        <Routes>
          <Route path="/" element={<Dashboard db={currentDb} navigate={nav} onNewStudent={() => open({ kind: 'student' })} />} /><Route path="/cursos" element={pagePath.replace(/\/$/, '') === '/cursos' ? Courses() : null} /><Route path="/cursos/:id" element={pagePath.startsWith('/cursos/') ? CourseDetail() : null} />
          <Route path="/alumnos" element={pagePath.replace(/\/$/, '') === '/alumnos' ? Students() : null} /><Route path="/alumnos/:id" element={pagePath.startsWith('/alumnos/') ? StudentDetail() : null} /><Route path="/inscripciones" element={pagePath.replace(/\/$/, '') === '/inscripciones' ? Enrollments() : null} />
          <Route path="/cuotas" element={pagePath.replace(/\/$/, '') === '/cuotas' ? ChargesPage({}) : null} /><Route path="/pendientes" element={pagePath.replace(/\/$/, '') === '/pendientes' ? ChargesPage({debts: true}) : null} /><Route path="/balance" element={pagePath.replace(/\/$/, '') === '/balance' ? Finances() : null} />
          <Route path="/reportes" element={pagePath.replace(/\/$/, '') === '/reportes' ? Reports() : null} /><Route path="/configuracion" element={pagePath.replace(/\/$/, '') === '/configuracion' ? Config() : null} />
          <Route path="*" element={<Empty text="La sección solicitada no existe." action="Volver al panel" onAction={() => nav('/')} />} />
        </Routes>
        <footer>CECLA Gestión <span>·</span> Centro de Capacitación Laboral N.º 111 <span>·</span> Desarrollado por G. Pasquinelli</footer>
      </div>
    </main>
    {saving && currentUser && <div className="saving-indicator"><span /> Guardando en Firebase…</div>}
    {dialog && <Modal title={dialog.kind === 'course' ? (dialog.item ? 'Editar curso' : 'Nuevo curso') : dialog.kind === 'student' ? (dialog.item ? 'Editar alumno' : 'Nuevo alumno') : dialog.kind === 'enrollment' ? (dialog.item ? 'Editar inscripción' : 'Nueva inscripción') : 'Actualizar estado de pago'} close={close}>
      {dialog.kind === 'course' && <CourseForm course={dialog.item} close={close} save={(course) => void commit({ ...currentDb, courses: currentDb.courses.some((item) => item.id === course.id) ? currentDb.courses.map((item) => item.id === course.id ? course : item) : [...currentDb.courses, course] }, 'Curso guardado correctamente.')} />}
      {dialog.kind === 'student' && <StudentForm d={currentDb} student={dialog.item} courseId={dialog.courseId} close={close} save={saveStudent} />}
      {dialog.kind === 'enrollment' && <EnrollmentForm d={currentDb} courseId={dialog.courseId} studentId={dialog.studentId} enrollment={dialog.item} close={close} save={saveEnrollment} />}
      {dialog.kind === 'charge' && <ChargeStatusForm charge={dialog.charge} close={close} save={(charge) => void commit({ ...currentDb, charges: currentDb.charges.map((item) => item.id === charge.id ? charge : item) }, 'Estado de pago actualizado.')} />}
    </Modal>}
  </div>;
}

export default App;

