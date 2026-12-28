import { useEffect, useState, type FormEvent } from 'react';
import { useToast } from '../components/Toast';
import { Field } from '../components/UI';
import {
  type Course, type Student, type Database, type Enrollment, type Charge,
  MONTH_OPTIONS, cooperadoraMonths, uid, today, round, makeRegistration, money, paymentBreakdownOf, paymentMethodDescription, type PaymentBreakdown,
} from '../domain/model';

const str = (form: FormData, key: string) => String(form.get(key) || '').trim();
const num = (form: FormData, key: string) => Number(form.get(key) || 0);
const fullName = (student: Student) => `${student.firstName} ${student.lastName}`.trim();

function Actions({ close, label = 'Guardar cambios' }: { close: () => void; label?: string }) {
  return <div className="form-actions"><button type="button" onClick={close}>Cancelar</button><button className="primary" type="submit">{label}</button></div>;
}

function MonthPicker({ selected, onChange }: { selected: number[]; onChange: (months: number[]) => void }) {
  const toggle = (month: number) => onChange(selected.includes(month)
    ? selected.filter((item) => item !== month)
    : [...selected, month].sort((a, b) => a - b));
  return (
    <div className="month-picker">
      {MONTH_OPTIONS.map(({ value, label }) => (
        <label className={`month-option ${selected.includes(value) ? 'selected' : ''}`} key={value}>
          <input type="checkbox" checked={selected.includes(value)} onChange={() => toggle(value)} />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );
}

export function CourseForm({ course, save, close }: { course?: Course; save: (course: Course) => void; close: () => void }) {
  const notify = useToast();
  const [months, setMonths] = useState<number[]>(cooperadoraMonths(course?.referenceMonths ?? []));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const year = num(form, 'year');
    if (!str(form, 'name') || !str(form, 'period') || !Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isFinite(num(form, 'hours')) || num(form, 'hours') < 0 || !Number.isFinite(num(form, 'monthlyAmount')) || num(form, 'monthlyAmount') < 0) { notify('warning', 'Revisá el nombre, período, ciclo y los importes del curso.'); return; }
    save({
      id: course?.id || uid(),
      name: str(form, 'name'),
      area: str(form, 'area'),
      teacher: str(form, 'teacher'),
      year,
      hours: num(form, 'hours'),
      period: str(form, 'period'),
      monthlyAmount: round(num(form, 'monthlyAmount')),
      referenceMonths: months,
      active: course?.active ?? true,
    });
  }
  return (
    <form onSubmit={submit}>
      <div className="form-section-title">Información de la capacitación</div>
      <div className="form-grid">
        <Field label="Nombre del curso"><input name="name" required defaultValue={course?.name} placeholder="Nombre de la capacitación" /></Field>
        <Field label="Área"><select name="area" required defaultValue={course?.area || 'Metalmecánica e industria'}>
          {['Metalmecánica e industria', 'Construcción e instalaciones', 'Gastronomía', 'Informática y administración', 'Diseño, estética y oficios creativos', 'Servicios'].map((area) => <option key={area}>{area}</option>)}
        </select></Field>
        <Field label="Docente"><input name="teacher" defaultValue={course?.teacher} placeholder="Nombre del docente" /></Field>
        <Field label="Ciclo lectivo"><input name="year" type="number" min="2000" max="2100" required defaultValue={course?.year ?? 2027} /></Field>
        <Field label="Duración (horas cátedra)"><input name="hours" type="number" min="0" defaultValue={course?.hours ?? 0} /></Field>
        <Field label="Período"><input name="period" required defaultValue={course?.period || 'A definir'} placeholder="Anual, cuatrimestral…" /></Field>
        <Field label="Cuota mensual sugerida ($)"><input name="monthlyAmount" type="number" min="0" step="0.01" defaultValue={course?.monthlyAmount || ''} placeholder="Se puede definir al inscribir" /></Field>
      </div>
      <div className="form-section-title">Meses que se tomarán como referencia</div>
      <p className="form-help">Seleccioná los meses de Cooperadora de marzo a diciembre. Enero y febrero quedan excluidos. No se generan cuotas para meses sin marcar.</p>
      <div className="month-actions"><button type="button" onClick={() => setMonths(MONTH_OPTIONS.map((item) => item.value))}>Seleccionar todos</button><button type="button" onClick={() => setMonths([])}>Limpiar selección</button></div>
      <MonthPicker selected={months} onChange={setMonths} />
      {course && <p className="hint">Los cambios de meses se aplican a las nuevas inscripciones. Las cuotas ya registradas de alumnos existentes se conservan.</p>}
      <Actions close={close} />
    </form>
  );
}

const breakdownTotal = (p: PaymentBreakdown) => round(p.cash + p.transfer + p.unspecified);

function PaymentFields({ existing, paid, prefix = '' }: { existing?: Charge; paid: number; prefix?: string }) {
  const previous = paymentBreakdownOf(existing);
  const previousPaid = breakdownTotal(previous);
  const [method, setMethod] = useState('');
  const [correct, setCorrect] = useState(false);
  if (!Number.isFinite(paid) || paid <= 0) return null;
  const delta = round(paid - previousPaid);
  const correcting = delta < 0 || (delta === 0 && correct);
  return <div className="registration-fields">
    <div className="form-section-title">Forma de pago</div>
    {previousPaid > 0 && existing && <p className="form-help">Pago registrado: {paymentMethodDescription(existing)}.</p>}
    {delta === 0 && <label className="registration-opt-in"><input type="checkbox" checked={correct} onChange={e => setCorrect(e.target.checked)} /> Corregir la forma de pago registrada</label>}
    {correcting ? <>
      <input type="hidden" name={prefix + 'paymentMode'} value="correct" />
      <p className="form-help">Distribuí el importe pagado acumulado ({money(paid)}). El total de las formas de pago debe coincidir.</p>
      <div className="form-grid">
        <Field label="Efectivo ($)"><input name={prefix + 'paymentCash'} type="number" min="0" step="0.01" required defaultValue={previous.cash} /></Field>
        <Field label="Transferencia ($)"><input name={prefix + 'paymentTransfer'} type="number" min="0" step="0.01" required defaultValue={previous.transfer} /></Field>
        {previous.unspecified > 0 && <Field label="Histórico sin especificar ($)"><input name={prefix + 'paymentUnknown'} type="number" min="0" max={previous.unspecified} step="0.01" required defaultValue={previous.unspecified} /></Field>}
      </div>
    </> : delta > 0 ? <>
      <Field label={previousPaid > 0 ? 'Forma del pago adicional (' + money(delta) + ')' : '¿Cómo abonó?'}>
        <select name={prefix + 'paymentMethod'} value={method} onChange={e => setMethod(e.target.value)} required>
          <option value="">Seleccionar forma de pago</option><option value="cash">Efectivo</option><option value="transfer">Transferencia</option><option value="mixed" disabled={delta < 0.02}>Efectivo y transferencia</option>
        </select>
      </Field>
      {method === 'mixed' && <><Field label="Parte del nuevo pago en efectivo ($)"><input name={prefix + 'paymentCash'} type="number" min="0.01" max={Math.max(0,round(delta - 0.01))} step="0.01" required /></Field><p className="form-help">El resto del nuevo pago se registrará como transferencia.</p></>}
      {previousPaid > 0 && <p className="form-help">Los importes registrados anteriormente se conservan. Para corregirlos, guardá el nuevo pago y volvé a abrir el concepto.</p>}
    </> : <p className="form-help">Se conserva la forma de pago anterior.</p>}
  </div>;
}

export function readPayment(form: FormData, paid: number, notify: ReturnType<typeof useToast>, existing?: Charge, prefix = ''): PaymentBreakdown | null {
  const previous = paymentBreakdownOf(existing);
  const delta = round(paid - breakdownTotal(previous));
  if (paid === 0) return { cash: 0, transfer: 0, unspecified: 0 };
  const invalid = () => { notify('warning', 'Revisá la forma de pago: los importes deben coincidir con el total abonado.'); return null; };
  if (delta < 0 || (delta === 0 && str(form,prefix + 'paymentMode') === 'correct')) {
    const p = { cash: round(num(form,prefix + 'paymentCash')), transfer: round(num(form,prefix + 'paymentTransfer')), unspecified: round(num(form,prefix + 'paymentUnknown')) };
    if (Object.values(p).some(v => !Number.isFinite(v) || v < 0) || p.unspecified > previous.unspecified || breakdownTotal(p) !== paid) return invalid();
    return p;
  }
  if (delta === 0) return previous;
  const method = str(form,prefix + 'paymentMethod');
  if (method === 'cash') return { ...previous, cash: round(previous.cash + delta) };
  if (method === 'transfer') return { ...previous, transfer: round(previous.transfer + delta) };
  if (method === 'mixed') {
    const cash = round(num(form,prefix + 'paymentCash'));
    if (!Number.isFinite(cash) || cash <= 0 || cash >= delta) return invalid();
    return { ...previous, cash: round(previous.cash + cash), transfer: round(previous.transfer + delta - cash) };
  }
  notify('warning', 'Seleccioná cómo se abonó el pago.'); return null;
}

function RegistrationFields({ existing, prefix = '' }: { existing?: Charge; prefix?: string }) {
  const [payment, setPayment] = useState(existing ? existing.paidAmount >= existing.amount && existing.amount > 0 ? 'paid' : existing.paidAmount > 0 ? 'partial' : 'unpaid' : 'unpaid');
  const [amount, setAmount] = useState(String(existing?.amount ?? 10000));
  const [partial, setPartial] = useState(existing?.paidAmount ? String(existing.paidAmount) : '');
  const paid = payment === 'paid' ? round(Number(amount)) : payment === 'partial' ? round(Number(partial)) : 0;
  return <div className="registration-fields">
    <div className="form-section-title">Inscripción · pago único por curso</div>
    <div className="form-grid">
      <Field label="Importe de inscripción ($)"><input name={prefix + 'registrationAmount'} type="number" min="0.01" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} /></Field>
      <Field label="Estado de inscripción"><select name={prefix + 'registrationState'} value={payment} onChange={e => setPayment(e.target.value)}><option value="unpaid">No pagó</option><option value="paid">Pagó el total</option><option value="partial">Pagó una parte</option></select></Field>
      {payment === 'partial' && <Field label="Importe abonado acumulado ($)"><input name={prefix + 'registrationPaid'} type="number" min="0.01" step="0.01" required value={partial} onChange={e => setPartial(e.target.value)} /></Field>}
    </div>
    <PaymentFields existing={existing} paid={paid} prefix={prefix} />
    <p className="form-help">No se repite mensualmente. El pago se registra manualmente.</p>
  </div>;
}
function readRegistration(form: FormData, enrollment: Enrollment, notify: ReturnType<typeof useToast>, existing?: Charge, prefix = ''): Charge | null {
  const amount = round(num(form, prefix + 'registrationAmount'));
  const state = str(form, prefix + 'registrationState');
  const paid = state === 'paid' ? amount : state === 'partial' ? round(num(form, prefix + 'registrationPaid')) : 0;
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(paid) || (state === 'partial' && (paid <= 0 || paid >= amount))) {
    notify('warning', 'Revisá el importe de inscripción y el pago parcial.'); return null;
  }
  const paymentBreakdown = readPayment(form, paid, notify, existing, prefix);
  if (!paymentBreakdown) return null;
  const changed = paid !== (existing?.paidAmount ?? 0) || JSON.stringify(paymentBreakdown) !== JSON.stringify(paymentBreakdownOf(existing));
  return { ...makeRegistration(enrollment, amount, paid), ...(existing ? { id: existing.id, period: existing.period, ...(existing.updatedAt ? { updatedAt: existing.updatedAt } : {}) } : {}), paymentBreakdown, ...(changed ? { updatedAt: new Date().toISOString() } : {}) };
}

export function StudentForm({ student, save, close, d, courseId }: { student?: Student; save: (student: Student, enrollments?: Enrollment[], registrations?: Charge[]) => void; close: () => void; d: Database; courseId?: string }) {
  const notify = useToast();
  const [selectedCourses, setSelectedCourses] = useState<string[]>(courseId ? [courseId] : []);
  const [monthsByCourse, setMonthsByCourse] = useState<Record<string, number[]>>(() => {
    const course = d.courses.find(c => c.id === courseId);
    return courseId ? { [courseId]: cooperadoraMonths(course?.referenceMonths ?? []) } : {};
  });
  const [dniInput, setDniInput] = useState(student?.dni ?? '');
  const dni = dniInput.replace(/\D/g, '');
  const matches = dni ? d.students.filter(item => item.dni.replace(/\D/g, '') === dni) : [];
  const existing = !student && matches.length === 1 && !/^0+$/.test(dni) ? matches[0] : undefined;
  const ambiguous = !student && matches.length > 1;
  const alreadyEnrolled = (course: Course) => !!existing && d.enrollments.some(e => e.studentId === existing.id && e.courseId === course.id && e.year === course.year);
  const activeCourses = d.courses.filter(c => c.active).sort((a,b)=>a.name.localeCompare(b.name));
  const availableCourses = activeCourses.filter(c => !alreadyEnrolled(c));
  const selectedAvailable = selectedCourses.filter(id => availableCourses.some(c => c.id === id));
  function changeDni(value: string) {
    setDniInput(value);
    const normalized = value.replace(/\D/g, '');
    const found = d.students.filter(item => item.dni.replace(/\D/g, '') === normalized);
    if (!student && found.length === 1) {
      const person = found[0];
      setSelectedCourses(current => current.filter(id => !d.enrollments.some(e => e.studentId === person.id && e.courseId === id && e.year === d.courses.find(c => c.id === id)?.year)));
    }
  }
  function toggleCourse(id: string) {
    setSelectedCourses(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
    const course = d.courses.find(c => c.id === id);
    setMonthsByCourse(current => ({ ...current, [id]: current[id] ?? cooperadoraMonths(course?.referenceMonths ?? []) }));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!/^[\d.\s-]+$/.test(dniInput) && dniInput !== student?.dni) { notify('warning', 'El DNI debe contener números, sin letras.'); return; }
    if (!dni || (/^0+$/.test(dni) && (!student || dni !== student.dni.replace(/\D/g, '')))) { notify('warning', 'Ingresá un DNI válido, no un número compuesto solo por ceros.'); return; }
    if (ambiguous || (student && matches.some(item => item.id !== student.id))) { notify('warning', 'Hay más de una ficha asociada a ese DNI. Revisá los registros antes de continuar.'); return; }
    if (!existing && (!str(form,'firstName') || !str(form,'lastName') || !str(form,'phone'))) { notify('warning', 'Completá los datos personales.'); return; }
    const person: Student = existing ?? { id: student?.id || uid(), firstName: str(form,'firstName'), lastName: str(form,'lastName'), dni, phone: str(form,'phone') };
    if (student) { save(person); return; }
    if (!selectedAvailable.length) { notify('warning', 'Seleccioná al menos un curso disponible en el que el alumno no esté inscripto.'); return; }
    const date = str(form, 'date');
    const enrollments: Enrollment[] = selectedAvailable.map(id => {
      const course = d.courses.find(c => c.id === id)!;
      const amount = round(num(form, `monthlyAmount-${id}`));
      return { id: uid(), studentId: person.id, courseId: id, year: course.year, date, active: true, referenceMonths: monthsByCourse[id] ?? [], monthlyAmount: amount };
    });
    if (enrollments.some(e => !Number.isFinite(e.monthlyAmount) || e.monthlyAmount < 0 || (e.referenceMonths.length > 0 && e.monthlyAmount <= 0))) { notify('warning', 'Ingresá un importe mensual válido para cada curso con meses de Cooperadora.'); return; }
    const registrations = enrollments.map(enrollment => readRegistration(form, enrollment, notify, undefined, `${enrollment.courseId}-`)).filter((item): item is Charge => !!item);
    if (registrations.length !== enrollments.length) return;
    save(person, enrollments, registrations);
  }
  return <form onSubmit={submit}>
    <div className="form-section-title">Datos del alumno</div>
    <Field label="DNI"><input name="dni" required autoFocus inputMode="numeric" value={dniInput} onChange={e => changeDni(e.target.value)} placeholder="Ingresá el DNI del alumno" /></Field>
    {existing && <p className="hint" role="status"><b>Alumno encontrado: {fullName(existing)}.</b> Se utilizará su ficha existente. Seleccioná los cursos nuevos; sus datos y pagos anteriores no cambiarán.</p>}
    {ambiguous && <p className="hint" role="alert">Hay varias fichas con ese DNI. Revisalas en Alumnos antes de inscribir.</p>}
    <div className="form-grid" key={existing?.id ?? student?.id ?? 'new'}>
      <Field label="Nombre"><input name="firstName" required={!existing} readOnly={!!existing} defaultValue={existing?.firstName ?? student?.firstName} placeholder="Nombre" /></Field>
      <Field label="Apellido"><input name="lastName" required={!existing} readOnly={!!existing} defaultValue={existing?.lastName ?? student?.lastName} placeholder="Apellido" /></Field>
      <Field label="Teléfono"><input name="phone" type="tel" required={!existing} readOnly={!!existing} defaultValue={existing?.phone ?? student?.phone} placeholder="Código de área y número" /></Field>
    </div>
    {!student && <>
      <div className="form-section-title">Cursos e inscripciones</div>
      <p className="form-help">Podés seleccionar uno o varios cursos para el mismo alumno. Se generará una inscripción independiente para cada uno.</p>
      <div className="form-grid">
        {activeCourses.map(c => <label key={c.id} className={`month-option ${selectedAvailable.includes(c.id) ? 'selected' : ''}`}>
          <input type="checkbox" disabled={alreadyEnrolled(c) || ambiguous} checked={selectedAvailable.includes(c.id)} onChange={() => toggleCourse(c.id)} />
          <span>{c.name} · {c.year}{alreadyEnrolled(c) ? ' · Ya inscripto' : ''}</span>
        </label>)}
      </div>
      {selectedAvailable.length > 0 && !ambiguous && <>
        <Field label="Fecha de inscripción"><input name="date" type="date" required defaultValue={today()} /></Field>
        {selectedAvailable.map(id => {
          const c = d.courses.find(item => item.id === id)!;
          return <div key={id}>
            <div className="form-section-title">{c.name} · {c.year}</div>
            <Field label="Cuota mensual de Cooperadora ($)"><input name={`monthlyAmount-${id}`} type="number" min={monthsByCourse[id]?.length ? "0.01" : "0"} step="0.01" required={!!monthsByCourse[id]?.length} defaultValue={c.monthlyAmount || ''} placeholder="Importe para este curso" /></Field>
            <p className="form-help">{c.period}. Seleccioná los meses a controlar para este curso.</p>
            <MonthPicker selected={monthsByCourse[id] ?? []} onChange={months => setMonthsByCourse(current => ({ ...current, [id]: months }))} />
            <RegistrationFields prefix={`${id}-`} />
          </div>;
        })}
      </>}
      <p className="hint">Cada curso tendrá sus propias cuotas y su propio registro de inscripción. El alumno se guardará una sola vez.</p>
    </>}
    <Actions close={close} label={student ? 'Guardar alumno' : existing ? 'Inscribir alumno existente' : 'Guardar e inscribir en cursos'} />
  </form>;
}

export function EnrollmentForm({ d, courseId, studentId, enrollment, save, close }: {
  d: Database; courseId?: string; studentId?: string; enrollment?: Enrollment; save: (enrollment: Enrollment, registration?: Charge) => void; close: () => void;
}) {
  const notify = useToast();
  const [selectedCourse, setSelectedCourse] = useState(enrollment?.courseId || courseId || '');
  const [addRegistration, setAddRegistration] = useState(!enrollment);
  const course = d.courses.find((item) => item.id === selectedCourse);
  const [months, setMonths] = useState<number[]>(cooperadoraMonths(enrollment?.referenceMonths ?? course?.referenceMonths ?? []));
  useEffect(() => {
    if (!enrollment) setMonths(cooperadoraMonths(course?.referenceMonths ?? []));
  }, [selectedCourse]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const selectedStudent = enrollment?.studentId || str(form, 'student');
    const monthlyAmount = round(num(form, 'monthlyAmount'));
    if (!course || (!course.active && !enrollment) || !d.students.some((student) => student.id === selectedStudent)) { notify('warning', 'Seleccioná un alumno y un curso disponibles.'); return; }
    if (d.enrollments.some((item) => item.id !== enrollment?.id && item.studentId === selectedStudent && item.courseId === selectedCourse && item.year === (enrollment?.year ?? course.year))) {
      notify('warning', 'Este alumno ya tiene una inscripción en este curso y ciclo. Editá la inscripción existente.');
      return;
    }
    if (!Number.isFinite(monthlyAmount) || monthlyAmount < 0 || (months.length > 0 && monthlyAmount <= 0)) {
      notify('warning', 'Ingresá el importe mensual correspondiente a este alumno.');
      return;
    }
    const nextEnrollment: Enrollment = {
      id: enrollment?.id || uid(), studentId: selectedStudent, courseId: selectedCourse, year: enrollment?.year ?? course.year,
      date: enrollment?.date || str(form, 'date') || today(), active: enrollment?.active ?? true,
      referenceMonths: months, monthlyAmount,
    };
    if (!existingRegistration && !addRegistration) { save(nextEnrollment); return; }
    const registration = readRegistration(form, nextEnrollment, notify, existingRegistration);
    if (registration) save(nextEnrollment, registration);
  }

  const existingRegistration = d.charges.find(c => c.enrollmentId === enrollment?.id && c.kind === 'registration');
  const selectedStudent = d.students.find((student) => student.id === (enrollment?.studentId || studentId));
  return (
    <form onSubmit={submit}>
      <div className="form-section-title">Vincular alumno con una capacitación</div>
      {enrollment ? <>
        <Field label="Curso"><input value={course?.name || ''} readOnly /></Field>
        <Field label="Alumno"><input value={selectedStudent ? fullName(selectedStudent) : ''} readOnly /></Field>
      </> : <>
        <Field label="Curso"><select value={selectedCourse} onChange={(event) => setSelectedCourse(event.target.value)} required>
          <option value="">Seleccionar curso</option>
          {d.courses.filter((item) => item.active).sort((a, b) => a.name.localeCompare(b.name)).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.year}</option>)}
        </select></Field>
        <Field label="Alumno"><select name="student" required defaultValue={studentId || ''}>
          <option value="">Seleccionar alumno</option>
          {d.students.slice().sort((a, b) => fullName(a).localeCompare(fullName(b))).map((student) => <option key={student.id} value={student.id}>{fullName(student)} · DNI {student.dni}</option>)}
        </select></Field>
      </>}
      <div className="form-grid">
        {!enrollment && <Field label="Fecha de inscripción"><input name="date" type="date" required defaultValue={today()} /></Field>}
        <Field label="Cuota mensual de Cooperadora ($)"><input name="monthlyAmount" type="number" min={months.length ? "0.01" : "0"} step="0.01" required={months.length > 0} key={selectedCourse} defaultValue={enrollment?.monthlyAmount ?? (course?.monthlyAmount || '')} placeholder="Importe acordado" /></Field>
      </div>
      {course && <>
        <div className="form-section-title">Meses a controlar · {enrollment?.year ?? course.year}</div>
        <p className="form-help">Cooperadora se registra de marzo a diciembre. Podés dejar los meses vacíos para registrar solo la inscripción. Los pagos anteriores se conservan.</p>
        <div className="month-actions"><button type="button" onClick={() => setMonths(MONTH_OPTIONS.map((item) => item.value))}>Marzo a diciembre</button><button type="button" onClick={() => setMonths([])}>Limpiar</button><button type="button" onClick={() => setMonths([3, 4, 5, 6])}>Marzo a junio</button><button type="button" onClick={() => setMonths([7, 8, 9, 10, 11, 12])}>Segundo semestre</button></div>
        <MonthPicker selected={months} onChange={setMonths} />
        {!enrollment && <div className="hint">Se crearán {months.length} registros mensuales para {course.name}. Todos comenzarán como <b>Impaga</b>; Arnaldo podrá marcar manualmente los meses que el alumno haya abonado y registrar pagos parciales.</div>}
      </>}
      {course && enrollment && !existingRegistration && <label className="registration-opt-in"><input type="checkbox" checked={addRegistration} onChange={e => setAddRegistration(e.target.checked)} /> Agregar registro de inscripción de $10.000 (no modifica los pagos anteriores)</label>}
      {course && (existingRegistration || addRegistration) && <RegistrationFields key={selectedCourse} existing={existingRegistration} />}
      <Actions close={close} label={enrollment ? 'Guardar inscripción' : 'Registrar inscripción'} />
    </form>
  );
}

export function ChargeStatusForm({ charge, save, close }: { charge: Charge; save: (charge: Charge) => void; close: () => void }) {
  const notify = useToast();
  const current = charge.paidAmount >= charge.amount && charge.amount > 0 ? 'paid' : charge.paidAmount > 0 ? 'partial' : 'unpaid';
  const [paymentState, setPaymentState] = useState<'unpaid' | 'partial' | 'paid'>(current);
  const [partialInput, setPartialInput] = useState(charge.paidAmount > 0 && charge.paidAmount < charge.amount ? String(charge.paidAmount) : '');
  const previewPaid = paymentState === 'paid' ? round(charge.amount) : paymentState === 'partial' ? round(Number(partialInput)) : 0;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const partial = round(num(form, 'paidAmount'));
    let paidAmount = 0;
    if (paymentState === 'paid') paidAmount = round(charge.amount);
    if (paymentState === 'partial') {
      if (!Number.isFinite(partial) || partial <= 0 || partial >= charge.amount) {
        notify('warning', 'El pago parcial debe ser mayor a cero y menor al importe total.');
        return;
      }
      paidAmount = partial;
    }
    const paymentBreakdown = readPayment(form, paidAmount, notify, charge);
    if (!paymentBreakdown) return;
    if (paidAmount === charge.paidAmount && JSON.stringify(paymentBreakdown) === JSON.stringify(paymentBreakdownOf(charge))) { close(); return; }
    save({ ...charge, paidAmount, paymentBreakdown, updatedAt: new Date().toISOString() });
  }
  return (
    <form onSubmit={submit}>
      <div className="charge-summary">
        <div><span>Concepto</span><b>{charge.label}</b></div>
        <div><span>Importe total</span><b>{charge.amount.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 })}</b></div>
      </div>
      <Field label="Estado informado por administración"><select value={paymentState} onChange={(event) => setPaymentState(event.target.value as typeof paymentState)}>
        <option value="unpaid">No pagó</option><option value="partial">Pagó una parte</option><option value="paid">Pagó el total</option>
      </select></Field>
      {paymentState === 'partial' && <Field label="Importe abonado acumulado ($)"><input name="paidAmount" type="number" min="0.01" max={Math.max(0, charge.amount - 0.01)} step="0.01" value={partialInput} onChange={e => setPartialInput(e.target.value)} required autoFocus /></Field>}
      <PaymentFields existing={charge} paid={previewPaid} />
      <p className="hint">Este registro es manual. No se inicia ningún cobro ni se procesa dinero desde el sistema.</p>
      <Actions close={close} label="Guardar estado" />
    </form>
  );
}
