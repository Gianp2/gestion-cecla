import { useEffect, useRef, useState, type FormEvent } from 'react';
import { NavLink, Routes, Route, useNavigate, useParams, useLocation } from 'react-router-dom';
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
import { repository } from './services/repository';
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

const match = (query: string, ...values: string[]) => values.join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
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
  downloadFile(name, '\ufeff' + rows.map((row) => row.map((value) => `"${String(value).replace(/^[=+@-](?=\D)/, "'$&").replace(/"/g, '""')}"`).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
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

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthReady(true);
      if (!user) { setAuthUser(null); setDb(null); return; }
      setLoadError(''); setSaving(true);
      try {
        const profileRef = doc(firestore, 'users', user.uid);
        let profile = await getDoc(profileRef);
        // Alta segura del perfil admin: solo el UID y correo institucional autorizados
        // pueden crear su propio documento inicial. La contraseña nunca se guarda en el código.
        if (!profile.exists()
          && user.uid === BOOTSTRAP_ADMIN_UID
          && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
          await setDoc(profileRef, { role: 'admin' });
          profile = await getDoc(profileRef);
        }
        if (!profile.exists() || profile.data().role !== 'admin') {
          notify('error', 'Esta cuenta no tiene permisos de administración. Contactá al responsable del sistema.', { title: 'Acceso denegado' }); await signOut(auth); setSaving(false); return;
        }
        // La primera carga inicializa el catálogo si está vacío.
        const data = await repository.load();
        setAuthUser(user); setDb(data);
      } catch (reason) {
        setLoadError(reason instanceof Error ? reason.message : 'No se pudo conectar con Firebase.');
        notify('error', 'No se pudo cargar la información institucional.', { title: 'Error de conexión' });
        setAuthUser(user); setDb(null);
      } finally { setSaving(false); }
    });
    return unsubscribe;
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
      await repository.save(next, currentDb);
      setDb(next); setDialog(null); notify('success', message); return true;
    } catch (reason) {
      console.error('No se pudo guardar en Firebase:', reason);
      notify('error', reason instanceof Error && reason.message.includes('límite de 500') ? reason.message : 'No se pudieron guardar los cambios. Revisá la conexión e intentá nuevamente.', { title: 'Error al guardar' });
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
    if (!course) { notify('warning', 'El curso seleccionado ya no está disponible.'); return; }
    if (currentDb.enrollments.some(item => item.id !== enrollment.id && item.studentId === enrollment.studentId && item.courseId === enrollment.courseId && item.year === enrollment.year)) {
      notify('warning', 'Este alumno ya está inscripto en ese curso y ciclo.'); return;
    }
    const existingCharges = currentDb.charges.filter((charge) => charge.enrollmentId === enrollment.id && charge.kind !== 'registration');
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
    return <div className="table-wrap"><table>
      <thead><tr><th>Alumno</th><th>Curso</th><th>Concepto / mes</th><th>Total</th><th>Pagado / forma de pago</th><th>Saldo</th><th>Estado</th><th /></tr></thead>
      <tbody>{sorted.map((charge) => {
        const enrollment = owner(charge);
        if (!enrollment) return null;
        const paid = paidFor(currentDb, charge.id);
        const student = currentDb.students.find((item) => item.id === enrollment.studentId);
        return <tr key={charge.id}>
          <td><b>{studentName(student)}</b><small>DNI {student?.dni || '—'}</small></td>
          <td>{courseName(enrollment.courseId)}</td><td>{charge.label || monthLabel(charge.period)}{charge.kind === 'registration' && <small>{monthLabel(charge.period)}</small>}{isSummerMonthlyCharge(charge) && <small>{charge.paidAmount > 0 ? 'Registro anterior a la corrección' : 'Cuota anterior · revisar en Configuración'}</small>}</td>
          <td>{money(charge.amount)}</td><td>{money(paid)}{paid > 0 && <small style={{ whiteSpace: 'normal', maxWidth: 200 }}>{paymentMethodDescription(charge)}</small>}</td><td>{money(Math.max(0, charge.amount - paid))}</td>
          <td><Pill value={status(currentDb, charge)} /></td>
          <td><button className="table-action" onClick={() => open({ kind: 'charge', charge })}><Edit3 size={14} /> Actualizar</button></td>
        </tr>;
      })}</tbody>
    </table>{!charges.length && <Empty text="Todavía no hay registros de pagos. Inscribí alumnos para comenzar a llevar el seguimiento." />}</div>;
  }

  function Dashboard() {
    const totals = balance(currentDb, currentDb.charges);
    const cleanup = summerCleanup(currentDb);
    const activeCourses = currentDb.courses.filter((course) => course.active);
    const activeEnrollments = currentDb.enrollments.filter((item) => item.active);

    // Agrupación mensual a partir de las cuotas reales registradas.
    const monthlyMap = new Map<string, { period: string; paid: number; pending: number; total: number }>();
    currentDb.charges.forEach((charge) => {
      const amount = Math.max(0, Number(charge.amount) || 0);
      const paid = paidFor(currentDb, charge.id, currentDb.charges);
      const current = monthlyMap.get(charge.period) ?? { period: charge.period, paid: 0, pending: 0, total: 0 };
      current.paid = round(current.paid + paid);
      current.pending = round(current.pending + Math.max(0, amount - paid));
      current.total = round(current.total + amount);
      monthlyMap.set(charge.period, current);
    });
    const monthlyData = [...monthlyMap.values()]
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((item) => ({
        ...item,
        label: monthLabel(item.period),
      }));

    // Cada curso toma sus cuotas desde la misma colección real de cargos.
    const coursePaymentData = currentDb.courses
      .map((course) => {
        const charges = courseCharges(currentDb, course.id);
        const courseTotals = balance(currentDb, charges);
        const students = activeEnrollments.filter((item) => item.courseId === course.id).length;
        return {
          id: course.id,
          name: course.name,
          paid: courseTotals.paid,
          pending: courseTotals.pending,
          total: courseTotals.total,
          rate: courseTotals.rate,
          students,
        };
      })
      .filter((course) => course.total > 0)
      .sort((a, b) => b.total - a.total)
      .reverse();

    const paymentDistribution = [
      { name: 'Pagado', value: totals.paid, color: '#5b927c' },
      { name: 'Pendiente', value: totals.pending, color: '#d7a35c' },
    ].filter((item) => item.value > 0);
    const hasFinancialData = totals.total > 0;
    const registrationTotals = balance(currentDb, currentDb.charges.filter(c => c.kind === 'registration'));
    const monthlyTotals = balance(currentDb, currentDb.charges.filter(c => c.kind !== 'registration'));
    const compactMoney = (value: number) => new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value || 0);

    const coursesToShow = activeCourses
      .map((course) => {
        const enrollments = activeEnrollments.filter((item) => item.courseId === course.id);
        const courseBalance = balance(currentDb, courseCharges(currentDb, course.id));
        return { course, enrollments: enrollments.length, courseBalance };
      })
      .sort((a, b) => b.enrollments - a.enrollments || a.course.name.localeCompare(b.course.name))
      .slice(0, 5);

    return <div className="dashboard-home">
      <div className="dashboard-welcome">
        <div>
          <span className="dashboard-eyebrow">CECLA Nº 111 · ADMINISTRACIÓN</span>
          <h1>Panel principal</h1>
          <p>Un resumen actualizado de los cursos, alumnos y finanzas de la institución.</p>
        </div>
        <button className="dashboard-primary-action" onClick={() => open({ kind: 'student' })}>
          <Plus size={16} /> Nuevo alumno
        </button>
      </div>

      {(cleanup.unpaid.length > 0 || cleanup.courses.length > 0 || cleanup.enrollments.length > 0) && <div className="panel section"><h2>Actualización de Cooperadora</h2><p>Hay registros anteriores de enero y febrero. Revisá la limpieza en Configuración para quitar las cuotas sin pagos.</p><button onClick={() => nav('/configuracion')}><Settings size={15} /> Revisar actualización</button></div>}
      <div className="dashboard-kpis">
        <article className="dashboard-kpi">
          <div className="dashboard-kpi-top">
            <span>Cursos activos</span>
            <span className="dashboard-kpi-icon"><GraduationCap size={17} /></span>
          </div>
          <strong>{activeCourses.length}</strong>
          <small>Capacitaciones disponibles</small>
        </article>
        <article className="dashboard-kpi">
          <div className="dashboard-kpi-top">
            <span>Alumnos inscriptos</span>
            <span className="dashboard-kpi-icon"><Users size={17} /></span>
          </div>
          <strong>{new Set(activeEnrollments.map(item => item.studentId)).size}</strong>
          <small>Inscripciones activas</small>
        </article>
        <article className="dashboard-kpi">
          <div className="dashboard-kpi-top">
            <span>Total recaudado</span>
            <span className="dashboard-kpi-icon"><Wallet size={17} /></span>
          </div>
          <strong>{money(totals.paid)}</strong>
          <small>{totals.rate.toFixed(1)}% del importe previsto</small>
        </article>
        <article className="dashboard-kpi">
          <div className="dashboard-kpi-top">
            <span>Saldo pendiente</span>
            <span className="dashboard-kpi-icon"><Clock size={17} /></span>
          </div>
          <strong>{money(totals.pending)}</strong>
          <small>{totals.unpaidCount} registros impagos</small>
        </article>
      </div>

      <section className="dashboard-chart-section">
        <div className="dashboard-section-title">
          <div>
            <span className="dashboard-card-kicker">ANÁLISIS FINANCIERO</span>
            <h2>Estado de los pagos</h2>
            <p>Visualización de los importes registrados en todos los cursos.</p>
          </div>
          <button className="dashboard-view-all" onClick={() => nav('/balance')}>
            Ver balance <ArrowUpRight size={14} />
          </button>
        </div>

        <div className="dashboard-charts-grid">
          <section className="dashboard-card dashboard-chart-card dashboard-monthly-chart">
            <div className="dashboard-card-heading">
              <div>
                <h3>Importes por período</h3>
                <p>Cuotas por mes de referencia e inscripciones por mes de alta.</p>
              </div>
              <span className="dashboard-heading-icon"><ChartPie size={17} /></span>
            </div>
            {monthlyData.length ? (
              <>
                <div className="dashboard-chart-legend">
                  <span><i className="legend-paid" /> Pagado</span>
                  <span><i className="legend-pending" /> Pendiente</span>
                </div>
                <div className="dashboard-chart-canvas dashboard-monthly-canvas">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={5}>
                      <CartesianGrid stroke="#edf1f4" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#8492a0', fontSize: 10 }} dy={8} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#8492a0', fontSize: 9 }} tickFormatter={(value) => compactMoney(Number(value))} width={66} />
                      <Tooltip
                        formatter={(value) => money(Number(value))}
                        labelFormatter={(label) => `Mes: ${String(label)}`}
                        contentStyle={{ border: '1px solid #e5ebf0', borderRadius: 9, fontSize: 11, boxShadow: '0 5px 18px rgba(20,40,60,.08)' }}
                      />
                      <Bar dataKey="paid" name="Pagado" fill="#5b927c" radius={[4, 4, 0, 0]} maxBarSize={26} />
                      <Bar dataKey="pending" name="Pendiente" fill="#d7a35c" radius={[4, 4, 0, 0]} maxBarSize={26} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <div className="dashboard-chart-empty">
                <ChartPie size={25} />
                <b>Todavía no hay movimientos</b>
                <span>Cuando se registren cuotas, vas a ver la evolución mensual.</span>
              </div>
            )}
          </section>

          <section className="dashboard-card dashboard-chart-card dashboard-distribution-chart">
            <div className="dashboard-card-heading">
              <div>
                <h3>Distribución general</h3>
                <p>Proporción cobrada y pendiente.</p>
              </div>
              <span className="dashboard-heading-icon"><Wallet size={17} /></span>
            </div>
            {hasFinancialData ? (
              <>
                <div className="dashboard-donut-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={paymentDistribution}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="66%"
                        outerRadius="88%"
                        paddingAngle={3}
                        stroke="none"
                      >
                        {paymentDistribution.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                      </Pie>
                      <Tooltip formatter={(value) => money(Number(value))} contentStyle={{ border: '1px solid #e5ebf0', borderRadius: 9, fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="dashboard-donut-center">
                    <strong>{totals.rate.toFixed(0)}%</strong>
                    <span>cobrado</span>
                  </div>
                </div>
                <div className="dashboard-distribution-legend">
                  <div><i className="legend-paid" /><span>Pagado</span><b>{money(totals.paid)}</b></div>
                  <div><i className="legend-pending" /><span>Pendiente</span><b>{money(totals.pending)}</b></div>
                </div>
                <div className="dashboard-distribution-total">
                  <span>Total previsto</span>
                  <b>{money(totals.total)}</b>
                </div>
              </>
            ) : (
              <div className="dashboard-chart-empty">
                <ChartPie size={25} />
                <b>Sin datos para comparar</b>
                <span>El gráfico se completará al cargar alumnos y pagos.</span>
              </div>
            )}
          </section>
        </div>
      </section>

      <section className="dashboard-card dashboard-course-chart-card">
        <div className="dashboard-card-heading">
          <div>
            <span className="dashboard-card-kicker">COMPARACIÓN</span>
            <h2>Estado financiero por curso</h2>
            <p>Comparación de importes cobrados y pendientes en cada capacitación.</p>
          </div>
          <button className="dashboard-view-all" onClick={() => nav('/cursos')}>
            Ver cursos <ArrowUpRight size={14} />
          </button>
        </div>
        {coursePaymentData.length ? (
          <>
            <div className="dashboard-chart-legend">
              <span><i className="legend-paid" /> Pagado</span>
              <span><i className="legend-pending" /> Pendiente</span>
            </div>
            <div className="dashboard-chart-canvas dashboard-course-canvas" style={{ height: Math.max(245, coursePaymentData.length * 34 + 32) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={coursePaymentData} layout="vertical" margin={{ top: 4, right: 18, left: 8, bottom: 0 }} barGap={4}>
                  <CartesianGrid stroke="#edf1f4" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: '#8492a0', fontSize: 9 }} tickFormatter={(value) => compactMoney(Number(value))} />
                  <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#607386', fontSize: 10 }} width={150} />
                  <Tooltip
                    formatter={(value) => money(Number(value))}
                    labelFormatter={(label) => String(label)}
                    contentStyle={{ border: '1px solid #e5ebf0', borderRadius: 9, fontSize: 11, boxShadow: '0 5px 18px rgba(20,40,60,.08)' }}
                  />
                  <Bar dataKey="paid" name="Pagado" stackId="payments" fill="#5b927c" radius={[0, 0, 0, 0]} maxBarSize={19} />
                  <Bar dataKey="pending" name="Pendiente" stackId="payments" fill="#d7a35c" radius={[0, 4, 4, 0]} maxBarSize={19} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <div className="dashboard-chart-empty dashboard-course-empty-chart">
            <GraduationCap size={25} />
            <b>Todavía no hay cuotas por curso</b>
            <span>Cuando los alumnos tengan cuotas registradas, vas a poder comparar el estado financiero de cada capacitación.</span>
          </div>
        )}
      </section>

      <div className="dashboard-main-grid">
        <section className="dashboard-card dashboard-finance-card">
          <div className="dashboard-card-heading">
            <div>
              <span className="dashboard-card-kicker">FINANZAS</span>
              <h2>Resumen de pagos</h2>
              <p>Seguimiento económico de todos los cursos.</p>
            </div>
            <span className="dashboard-heading-icon"><Wallet size={18} /></span>
          </div>
          <div className="dashboard-revenue">
            <span>Recaudación registrada</span>
            <strong>{money(totals.paid)}</strong>
            <small>Sobre {money(totals.total)} previstos</small><small>Inscripciones: {money(registrationTotals.paid)} · Cuotas: {money(monthlyTotals.paid)}</small>
          </div>
          <div className="dashboard-payment-progress">
            <div className="dashboard-progress-heading">
              <span>Porcentaje cobrado</span>
              <b>{totals.rate.toFixed(1)}%</b>
            </div>
            <div className="dashboard-progress-track">
              <span style={{ width: `${Math.max(0, Math.min(100, totals.rate))}%` }} />
            </div>
          </div>
          <div className="dashboard-finance-breakdown">
            <div><span className="dashboard-dot dashboard-dot-total" /><small>Total previsto</small><b>{money(totals.total)}</b></div>
            <div><span className="dashboard-dot dashboard-dot-paid" /><small>Pagado</small><b>{money(totals.paid)}</b></div>
            <div><span className="dashboard-dot dashboard-dot-pending" /><small>Pendiente</small><b>{money(totals.pending)}</b></div>
          </div>
          <button className="dashboard-text-link" onClick={() => nav('/balance')}>
            Consultar balance completo <ArrowUpRight size={15} />
          </button>
        </section>

        <section className="dashboard-card dashboard-courses-card">
          <div className="dashboard-card-heading">
            <div>
              <span className="dashboard-card-kicker">FORMACIÓN</span>
              <h2>Resumen de cursos</h2>
              <p>Actividad de las capacitaciones vigentes.</p>
            </div>
            <button className="dashboard-view-all" onClick={() => nav('/cursos')}>
              Ver todos <ArrowUpRight size={14} />
            </button>
          </div>
          {coursesToShow.length ? (
            <div className="dashboard-course-list">
              {coursesToShow.map(({ course, enrollments, courseBalance }) => (
                <button className="dashboard-course-item" key={course.id} onClick={() => nav(`/cursos/${course.id}`)}>
                  <span className="dashboard-course-symbol"><BookOpen size={16} /></span>
                  <span className="dashboard-course-info">
                    <b>{course.name}</b>
                    <small>{enrollments === 1 ? '1 alumno inscripto' : `${enrollments} alumnos inscriptos`}</small>
                  </span>
                  <span className="dashboard-course-status">
                    {enrollments > 0 ? <><b>{courseBalance.rate.toFixed(0)}%</b><small>pagado</small></> : <><b>—</b><small>Sin alumnos</small></>}
                  </span>
                  <ArrowUpRight className="dashboard-course-arrow" size={15} />
                </button>
              ))}
            </div>
          ) : (
            <div className="dashboard-course-empty">
              <GraduationCap size={22} />
              <b>No hay cursos activos</b>
              <span>Cuando agregues capacitaciones, aparecerán en este resumen.</span>
            </div>
          )}
        </section>
      </div>

      <div className="dashboard-quick-access">
        <div className="dashboard-quick-copy">
          <b>Accesos directos</b>
          <span>Las tareas más habituales, siempre a mano.</span>
        </div>
        <button onClick={() => nav('/alumnos')}><Users size={16} /> Alumnos <ArrowUpRight size={13} /></button>
        <button onClick={() => nav('/inscripciones')}><ClipboardList size={16} /> Inscripciones <ArrowUpRight size={13} /></button>
        <button onClick={() => nav('/cuotas')}><Wallet size={16} /> Estado de cuotas <ArrowUpRight size={13} /></button>
      </div>
    </div>;
  }

  function Courses() {
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const filtered = currentDb.courses.filter((course) => match(query, course.name, course.teacher, course.area)
      && (filter === 'all' || course.active === (filter === 'active'))).sort((a, b) => a.name.localeCompare(b.name));
    return <>
      <Heading title="Cursos" sub="Administrá las 18 capacitaciones, sus períodos y los meses que se tomarán como referencia." action="Nuevo curso" onAction={() => open({ kind: 'course' })} />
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
    const { id } = useParams();
    const course = currentDb.courses.find((item) => item.id === id);
    if (!course) return <Empty text="No encontramos el curso solicitado." action="Volver a cursos" onAction={() => nav('/cursos')} />;
    const result = balance(currentDb, courseCharges(currentDb, course.id));
    const enrollments = currentDb.enrollments.filter((item) => item.courseId === course.id);
    return <>
      <button className="back" onClick={() => nav('/cursos')}><ArrowLeft size={16} /> Volver a cursos</button>
      <Heading title={course.name} sub={`${course.area} · ${course.period} · Ciclo ${course.year}`} action="Inscribir alumno" onAction={() => open({ kind: 'enrollment', courseId: course.id })} />
      <div className="toolbar">{course.active && <button onClick={() => open({ kind: 'student', courseId: course.id })}><Plus size={15} /> Nuevo alumno en este curso</button>}<button onClick={() => open({ kind: 'course', item: course })}><Edit3 size={15} /> Editar curso</button><button onClick={() => void commit({ ...currentDb, courses: currentDb.courses.map((item) => item.id === course.id ? { ...item, active: !item.active } : item) }, 'Estado del curso actualizado.')}><Archive size={15} />{course.active ? 'Archivar' : 'Reactivar'}</button><button className="danger-button" onClick={() => deleteCourse(course)}><Trash2 size={15} /> Eliminar curso</button><Pill value={course.active ? 'Activo' : 'Archivado'} /></div>
      <div className="panel section"><div className="course-facts"><div><small>Horas cátedra</small><b>{course.hours || 'A definir'}</b></div><div><small>Período</small><b>{course.period}</b></div><div><small>Cuota mensual sugerida</small><b>{money(course.monthlyAmount)}</b></div><div><small>Docente</small><b>{course.teacher || 'A definir'}</b></div></div><div className="divider-line" /><div className="reference-months"><small>Meses de referencia configurados</small><b>{course.referenceMonths.length ? monthsLabel(course.referenceMonths) : 'Todavía no se seleccionaron meses'}</b></div><div className="divider-line" /><BalanceLine {...result} /></div>
      <div className="panel section"><div className="section-head"><div><h2>Alumnos inscriptos</h2><p>Personas vinculadas a esta capacitación.</p></div><button onClick={() => open({ kind: 'enrollment', courseId: course.id })}><Plus size={15} /> Inscribir alumno</button></div>
        {enrollments.length ? <div className="table-wrap"><table><thead><tr><th>Alumno</th><th>DNI</th><th>Meses</th><th>Importe mensual</th><th>Pagado</th><th>Pendiente</th><th /></tr></thead><tbody>{enrollments.map((enrollment) => {
          const charges = enrollmentCharges(currentDb, enrollment.id); const b = balance(currentDb, charges); const student = currentDb.students.find((item) => item.id === enrollment.studentId);
          return <tr key={enrollment.id}><td><b>{studentName(student)}</b></td><td>{student?.dni || '—'}</td><td>{enrollment.referenceMonths.length}</td><td>{money(enrollment.monthlyAmount)}</td><td>{money(b.paid)}</td><td>{money(b.pending)}</td><td><div className="table-actions"><button onClick={() => open({ kind: 'enrollment', item: enrollment })}><Edit3 size={13} /> Meses</button><button onClick={() => nav(`/alumnos/${enrollment.studentId}`)}>Ficha <ArrowUpRight size={14} /></button></div></td></tr>;
        })}</tbody></table></div> : <Empty text="Todavía no hay alumnos inscriptos en este curso." action="Inscribir primer alumno" onAction={() => open({ kind: 'enrollment', courseId: course.id })} />}
      </div>
      <div className="panel section"><div className="section-head"><div><h2>Seguimiento mensual</h2><p>Marcá manualmente los meses pagados o los pagos parciales.</p></div></div><ChargeTable charges={courseCharges(currentDb, course.id)} /></div>
    </>;
  }

  function Students() {
    const [query, setQuery] = useState('');
    const [exporting, setExporting] = useState(false);
    const exportingRef = useRef(false);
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
    const { id } = useParams();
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
      <div className="panel section"><h2>Inscripción y cuotas</h2><ChargeTable charges={studentCharges(currentDb, student.id)} /></div>
    </>;
  }

  function Enrollments() {
    const [query, setQuery] = useState('');
    const filtered = currentDb.enrollments.filter((enrollment) => match(query, getStudentName(enrollment.studentId), courseName(enrollment.courseId)));
    return <>
      <Heading title="Inscripciones" sub="Consultá qué alumnos están vinculados con cada capacitación." action="Nueva inscripción" onAction={() => open({ kind: 'enrollment' })} />
      <div className="toolbar"><SearchBox value={query} onChange={setQuery} placeholder="Buscar alumno o curso…" /></div>
      <div className="panel table-wrap">{filtered.length ? <table><thead><tr><th>Alumno</th><th>DNI</th><th>Curso</th><th>Meses de referencia</th><th>Importe mensual</th><th>Pago de inscripción</th><th>Estado</th><th /></tr></thead><tbody>{filtered.map((enrollment) => {
        const student = currentDb.students.find((item) => item.id === enrollment.studentId);
        return <tr key={enrollment.id}><td><b>{studentName(student)}</b></td><td>{student?.dni || '—'}</td><td>{courseName(enrollment.courseId)}</td><td>{monthsLabel(enrollment.referenceMonths) || '—'}</td><td>{money(enrollment.monthlyAmount)}</td><td>{(() => { const fee = currentDb.charges.find(c => c.enrollmentId === enrollment.id && c.kind === 'registration'); return fee ? <><Pill value={status(currentDb, fee)} /><small>{money(fee.paidAmount)} / {money(fee.amount)}</small>{fee.paidAmount > 0 && <small style={{ whiteSpace: 'normal', maxWidth: 200 }}>{paymentMethodDescription(fee)}</small>}<button className="small" onClick={() => open({ kind: 'charge', charge: fee })}>Actualizar</button></> : <button className="small" onClick={() => open({ kind: 'enrollment', item: enrollment })}>Registrar inscripción</button>; })()}</td><td><Pill value={enrollment.active ? 'Activo' : 'Inactivo'} /></td><td><button onClick={() => nav(`/alumnos/${enrollment.studentId}`)}>Ver alumno <ArrowUpRight size={14} /></button></td></tr>;
      })}</tbody></table> : <Empty text="Todavía no hay inscripciones registradas." action="Crear primera inscripción" onAction={() => open({ kind: 'enrollment' })} />}</div>
    </>;
  }

  function ChargesPage({ debts = false }: { debts?: boolean }) {
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState(debts ? 'Pendientes' : 'Todas');
    const [concept, setConcept] = useState('all');
    const [courseId, setCourseId] = useState('');
    const [method, setMethod] = useState<'all'|'cash'|'transfer'|'unspecified'>('all');
    const charges = currentDb.charges.filter((charge) => {
      const enrollment = owner(charge); if (!enrollment) return false;
      const currentStatus = status(currentDb, charge); const pending = paidFor(currentDb, charge.id) < charge.amount;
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
      <div className="toolbar filters-toolbar"><SearchBox value={query} onChange={setQuery} placeholder="Buscar alumno, curso o mes…" /><select value={courseId} onChange={(event) => setCourseId(event.target.value)}><option value="">Todos los cursos</option>{currentDb.courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}</select><select aria-label="Concepto" value={concept} onChange={e => setConcept(e.target.value)}><option value="all">Todos los conceptos</option><option value="registration">Inscripciones</option><option value="monthly">Cuotas mensuales</option></select><select aria-label="Forma de pago" value={method} onChange={e => setMethod(e.target.value as typeof method)}><option value="all">Todas las formas de pago</option><option value="cash">Efectivo</option><option value="transfer">Transferencia</option><option value="unspecified">Sin especificar</option></select><select value={filter} onChange={(event) => setFilter(event.target.value)}>{['Todas', 'Pendientes', 'Impaga', 'Pago parcial', 'Pagada'].map((item) => <option key={item}>{item}</option>)}</select></div>
      <div className="panel"><ChargeTable charges={charges} /></div>
    </>;
  }

  function Finances() {
    const [year, setYear] = useState('');
    const [month, setMonth] = useState('');
    const [courseId, setCourseId] = useState('');
    const courses = currentDb.courses.filter((course) => (!year || course.year === Number(year)) && (!courseId || course.id === courseId));
    const all = currentDb.charges.filter((charge) => {
      const enrollment = owner(charge);
      return enrollment && courses.some((course) => course.id === enrollment.courseId) && (!month || charge.period === month);
    });
    const result = balance(currentDb, all);
    const methods = sumPaymentBreakdown(all);
    return <>
      <Heading title="Balances" sub="Control individual por curso y consolidado general de los importes registrados." />
      <div className="toolbar"><select value={year} onChange={(event) => setYear(event.target.value)}><option value="">Todos los ciclos</option>{[...new Set(currentDb.courses.map((course) => course.year))].sort().map((item) => <option key={item}>{item}</option>)}</select><select value={courseId} onChange={(event) => setCourseId(event.target.value)}><option value="">Todos los cursos</option>{currentDb.courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}</select><label className="filter-label">Mes <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label><button onClick={() => { setYear(''); setMonth(''); setCourseId(''); }}>Limpiar filtros</button></div>
      <div className="metrics"><Metric label="Total previsto" value={money(result.total)} icon={<FileText />} /><Metric label="Total pagado" value={money(result.paid)} icon={<Wallet />} /><Metric label="Saldo pendiente" value={money(result.pending)} icon={<Clock />} /><Metric label="Porcentaje pagado" value={`${result.rate.toFixed(1)}%`} icon={<ChartPie />} /></div>
      <div className="panel section"><h2>Importes pagados por forma de pago</h2><div className="details"><div><small>Efectivo</small><b>{money(methods.cash)}</b></div><div><small>Transferencia</small><b>{money(methods.transfer)}</b></div><div><small>Sin especificar (histórico)</small><b>{money(methods.unspecified)}</b></div></div></div>
      <div className="panel section"><h2>Balance general</h2><p>Porcentaje del importe previsto que ya fue marcado como pagado.</p><BalanceLine {...result} /><div className="form-grid"><div><h2>Inscripciones</h2><BalanceLine {...balance(currentDb, all.filter(c => c.kind === 'registration'))} /></div><div><h2>Cuotas mensuales</h2><BalanceLine {...balance(currentDb, all.filter(c => c.kind !== 'registration'))} /></div></div></div>
      <div className="panel section"><div className="section-head"><div><h2>Balance por curso</h2><p>Comparación individual de cada capacitación.</p></div></div>
        {courses.length ? <div className="table-wrap"><table><thead><tr><th>Curso</th><th>Previsto</th><th>Pagado</th><th>Inscripciones pagadas</th><th>Cuotas pagadas</th><th>Pendiente</th><th>Avance</th><th>Alumnos</th></tr></thead><tbody>{courses.map((course) => {
          const current = balance(currentDb, all.filter((charge) => owner(charge)?.courseId === course.id));
          const studentCount = currentDb.enrollments.filter((enrollment) => enrollment.courseId === course.id && enrollment.active).length;
          return <tr key={course.id}><td><b>{course.name}</b></td><td>{money(current.total)}</td><td>{money(current.paid)}</td><td>{money(balance(currentDb, all.filter(c => owner(c)?.courseId === course.id && c.kind === 'registration')).paid)}</td><td>{money(balance(currentDb, all.filter(c => owner(c)?.courseId === course.id && c.kind !== 'registration')).paid)}</td><td>{money(current.pending)}</td><td><div className="progress-cell"><Progress value={current.rate} /><small>{current.rate.toFixed(1)}% pagado</small></div></td><td>{studentCount}</td></tr>;
        })}</tbody></table></div> : <Empty text="No hay cursos para los filtros seleccionados." />}
      </div>
      <div className="panel section"><h2>Comparativa visual</h2>{courses.length && all.length ? <ResponsiveContainer width="100%" height={300}><BarChart data={courses.map((course) => ({ name: course.name, ...balance(currentDb, all.filter((charge) => owner(charge)?.courseId === course.id)) }))} margin={{ bottom: 8 }}><CartesianGrid vertical={false} stroke="#edf1f6" /><XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} /><YAxis tickFormatter={(value) => `$${Math.round(value / 1000)}k`} /><Tooltip formatter={(value: number) => money(value)} /><Bar dataKey="paid" name="Pagado" fill="#17477b" radius={[5, 5, 0, 0]} /><Bar dataKey="pending" name="Pendiente" fill="#d9e2ef" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer> : <Empty text="La comparativa se mostrará cuando haya importes registrados." />}</div>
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
          <Route path="/" element={<Dashboard />} /><Route path="/cursos" element={<Courses />} /><Route path="/cursos/:id" element={<CourseDetail />} />
          <Route path="/alumnos" element={<Students />} /><Route path="/alumnos/:id" element={<StudentDetail />} /><Route path="/inscripciones" element={<Enrollments />} />
          <Route path="/cuotas" element={<ChargesPage />} /><Route path="/pendientes" element={<ChargesPage debts />} /><Route path="/balance" element={<Finances />} />
          <Route path="/reportes" element={<Reports />} /><Route path="/configuracion" element={<Config />} />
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
