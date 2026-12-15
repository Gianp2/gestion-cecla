import { useEffect, useState, type FormEvent } from 'react';
import { Field } from '../components/UI';
import {
  type Course, type Student, type Database, type Enrollment, type Charge,
  MONTH_OPTIONS, uid, today, round,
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
  const [months, setMonths] = useState<number[]>(course?.referenceMonths ?? []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const year = num(form, 'year');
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
      <p className="form-help">Seleccioná únicamente los meses que corresponden a este curso. No se generan cuotas para los meses que queden sin marcar.</p>
      <div className="month-actions"><button type="button" onClick={() => setMonths(MONTH_OPTIONS.map((item) => item.value))}>Seleccionar todos</button><button type="button" onClick={() => setMonths([])}>Limpiar selección</button></div>
      <MonthPicker selected={months} onChange={setMonths} />
      {course && <p className="hint">Los cambios de meses se aplican a las nuevas inscripciones. Las cuotas ya registradas de alumnos existentes se conservan.</p>}
      <Actions close={close} />
    </form>
  );
}

export function StudentForm({ student, save, close, d }: { student?: Student; save: (student: Student) => void; close: () => void; d: Database }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const dni = str(form, 'dni').replace(/\D/g, '');
    if (d.students.some((item) => item.id !== student?.id && item.dni.replace(/\D/g, '') === dni)) {
      alert('Ya existe un alumno registrado con ese DNI.');
      return;
    }
    save({
      id: student?.id || uid(),
      firstName: str(form, 'firstName'),
      lastName: str(form, 'lastName'),
      dni,
      phone: str(form, 'phone'),
    });
  }
  return (
    <form onSubmit={submit}>
      <div className="form-section-title">Datos del alumno</div>
      <div className="form-grid">
        <Field label="Nombre"><input name="firstName" required autoFocus defaultValue={student?.firstName} placeholder="Nombre" /></Field>
        <Field label="Apellido"><input name="lastName" required defaultValue={student?.lastName} placeholder="Apellido" /></Field>
        <Field label="DNI"><input name="dni" required inputMode="numeric" defaultValue={student?.dni} placeholder="Sin puntos" /></Field>
        <Field label="Teléfono"><input name="phone" type="tel" required defaultValue={student?.phone} placeholder="Código de área y número" /></Field>
      </div>
      <Actions close={close} label={student ? 'Guardar alumno' : 'Agregar alumno'} />
    </form>
  );
}

export function EnrollmentForm({ d, courseId, studentId, enrollment, save, close }: {
  d: Database; courseId?: string; studentId?: string; enrollment?: Enrollment; save: (enrollment: Enrollment) => void; close: () => void;
}) {
  const [selectedCourse, setSelectedCourse] = useState(enrollment?.courseId || courseId || '');
  const course = d.courses.find((item) => item.id === selectedCourse);
  const [months, setMonths] = useState<number[]>(enrollment?.referenceMonths ?? course?.referenceMonths ?? []);
  useEffect(() => {
    if (!enrollment) setMonths(course?.referenceMonths ?? []);
  }, [selectedCourse]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const selectedStudent = enrollment?.studentId || str(form, 'student');
    const monthlyAmount = round(num(form, 'monthlyAmount'));
    if (!course || !course.active || !d.students.some((student) => student.id === selectedStudent)) return;
    if (d.enrollments.some((item) => item.id !== enrollment?.id && item.studentId === selectedStudent && item.courseId === selectedCourse && item.active)) {
      alert('Este alumno ya tiene una inscripción activa en el curso.');
      return;
    }
    if (!months.length) {
      alert('Seleccioná al menos un mes de referencia para generar el seguimiento de cuotas.');
      return;
    }
    if (monthlyAmount <= 0) {
      alert('Ingresá el importe mensual correspondiente a este alumno.');
      return;
    }
    save({
      id: enrollment?.id || uid(), studentId: selectedStudent, courseId: selectedCourse, year: enrollment?.year ?? course.year,
      date: enrollment?.date || str(form, 'date'), active: enrollment?.active ?? true,
      referenceMonths: months, monthlyAmount,
    });
  }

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
        <Field label="Importe mensual ($)"><input name="monthlyAmount" type="number" min="0.01" step="0.01" required defaultValue={enrollment?.monthlyAmount ?? course?.monthlyAmount ?? ''} placeholder="Importe acordado" /></Field>
      </div>
      {course && <>
        <div className="form-section-title">Meses a controlar · {enrollment?.year ?? course.year}</div>
        <p className="form-help">Elegí los meses que se tomarán como referencia para esta inscripción. Los meses que ya tengan pagos registrados no se pueden quitar.</p>
        <div className="month-actions"><button type="button" onClick={() => setMonths(MONTH_OPTIONS.map((item) => item.value))}>Todos los meses</button><button type="button" onClick={() => setMonths([])}>Limpiar</button><button type="button" onClick={() => setMonths([1, 2, 3, 4, 5, 6])}>Primer semestre</button><button type="button" onClick={() => setMonths([7, 8, 9, 10, 11, 12])}>Segundo semestre</button></div>
        <MonthPicker selected={months} onChange={setMonths} />
        {!enrollment && <div className="hint">Se crearán {months.length} registros mensuales para {course.name}. Todos comenzarán como <b>Impaga</b>; Arnaldo podrá marcar manualmente los meses que el alumno haya abonado y registrar pagos parciales.</div>}
      </>}
      <Actions close={close} label={enrollment ? 'Guardar inscripción' : 'Registrar inscripción'} />
    </form>
  );
}

export function ChargeStatusForm({ charge, save, close }: { charge: Charge; save: (charge: Charge) => void; close: () => void }) {
  const current = charge.paidAmount >= charge.amount && charge.amount > 0 ? 'paid' : charge.paidAmount > 0 ? 'partial' : 'unpaid';
  const [paymentState, setPaymentState] = useState<'unpaid' | 'partial' | 'paid'>(current);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const partial = round(num(form, 'paidAmount'));
    let paidAmount = 0;
    if (paymentState === 'paid') paidAmount = charge.amount;
    if (paymentState === 'partial') {
      if (partial <= 0 || partial >= charge.amount) {
        alert('El pago parcial debe ser mayor a cero y menor al importe total.');
        return;
      }
      paidAmount = partial;
    }
    save({ ...charge, paidAmount, updatedAt: new Date().toISOString() });
  }
  return (
    <form onSubmit={submit}>
      <div className="charge-summary">
        <div><span>Mes de referencia</span><b>{charge.label}</b></div>
        <div><span>Importe total</span><b>{charge.amount.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 })}</b></div>
      </div>
      <Field label="Estado informado por administración"><select value={paymentState} onChange={(event) => setPaymentState(event.target.value as typeof paymentState)}>
        <option value="unpaid">No pagó</option><option value="partial">Pagó una parte</option><option value="paid">Pagó el total</option>
      </select></Field>
      {paymentState === 'partial' && <Field label="Importe que pagó ($)"><input name="paidAmount" type="number" min="0.01" max={Math.max(0, charge.amount - 0.01)} step="0.01" defaultValue={charge.paidAmount > 0 && charge.paidAmount < charge.amount ? charge.paidAmount : ''} required autoFocus /></Field>}
      <p className="hint">Este registro es manual. No se inicia ningún cobro ni se procesa dinero desde el sistema.</p>
      <Actions close={close} label="Guardar estado" />
    </form>
  );
}
