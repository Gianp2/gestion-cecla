import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  writeBatch,
  runTransaction,
  type DocumentData,
} from 'firebase/firestore';
import { firestore } from '../lib/firebase';
import { emptyDatabase, normalizePaymentBreakdown, cooperadoraMonths, isSummerMonthlyCharge, summerCleanup, type Database, type Course, type Student, type Enrollment, type Charge } from '../domain/model';
import { INITIAL_COURSES } from '../domain/catalog';

const COLLECTIONS = ['courses', 'students', 'enrollments', 'charges'] as const;
type CollectionName = (typeof COLLECTIONS)[number];

function normalizeCourse(data: DocumentData, id: string): Course {
  return {
    id,
    name: String(data.name ?? ''),
    area: String(data.area ?? ''),
    teacher: String(data.teacher ?? ''),
    year: Number(data.year ?? 2027),
    hours: Number(data.hours ?? 0),
    period: String(data.period ?? data.development ?? 'A definir'),
    monthlyAmount: Number(data.monthlyAmount ?? data.fee ?? 0),
    referenceMonths: Array.isArray(data.referenceMonths) ? data.referenceMonths.map(Number).filter((month: number) => month >= 1 && month <= 12) : [],
    active: data.active !== false,
  };
}

function normalizeStudent(data: DocumentData, id: string): Student {
  const oldName = String(data.name ?? '').trim();
  const parts = oldName.split(/\s+/).filter(Boolean);
  return {
    id,
    firstName: String(data.firstName ?? parts.shift() ?? ''),
    lastName: String(data.lastName ?? parts.join(' ')),
    dni: String(data.dni ?? ''),
    phone: String(data.phone ?? ''),
  };
}

function normalizeEnrollment(data: DocumentData, id: string, courses: Course[], charges: Charge[]): Enrollment {
  const course = courses.find((item) => item.id === String(data.courseId ?? ''));
  const oldCharges = charges.filter((charge) => charge.enrollmentId === id);
  const inferredMonths = oldCharges.filter(c => c.kind !== 'registration').map((charge) => Number(charge.period.slice(5, 7))).filter((month) => month >= 1 && month <= 12);
  return {
    id,
    studentId: String(data.studentId ?? ''),
    courseId: String(data.courseId ?? ''),
    year: Number(data.year ?? course?.year ?? 2027),
    date: String(data.date ?? ''),
    active: data.active !== false,
    referenceMonths: Array.isArray(data.referenceMonths) ? data.referenceMonths.map(Number) : inferredMonths,
    monthlyAmount: Number(data.monthlyAmount ?? course?.monthlyAmount ?? 0),
  };
}

function normalizeCharge(data: DocumentData, id: string): Charge {
  const oldPeriod = String(data.period ?? data.due ?? '');
  const period = /^\d{4}-\d{2}/.test(oldPeriod) ? oldPeriod.slice(0, 7) : '';
  return {
    id,
    enrollmentId: String(data.enrollmentId ?? ''),
    period,
    kind: data.kind === 'registration' ? 'registration' : 'monthly',
    label: String(data.label ?? period),
    amount: Number(data.amount ?? 0),
    paidAmount: Number(data.paidAmount ?? 0),
    ...(data.paymentBreakdown && typeof data.paymentBreakdown === 'object' ? { paymentBreakdown: normalizePaymentBreakdown(Number(data.amount ?? 0), Number(data.paidAmount ?? 0), data.paymentBreakdown) } : {}),
    ...(typeof data.updatedAt === 'string' ? { updatedAt: data.updatedAt } : {}),
  };
}

async function seedCatalog() {
  const snapshot = await getDocs(collection(firestore, 'courses'));
  const markerId = '__catalog_initialized';
  if (snapshot.docs.some(item => item.id === markerId)) return;
  const batch = writeBatch(firestore);
  // Existing installations keep their current catalog, including intentional deletions.
  if (snapshot.empty) INITIAL_COURSES.forEach(course => batch.set(doc(firestore, 'courses', course.id), course));
  batch.set(doc(firestore, 'courses', markerId), { initialized: true });
  await batch.commit();
}

async function readCollection(name: CollectionName, fromServer = false) {
  const ref = collection(firestore, name);
  const snapshot = await (fromServer ? getDocsFromServer(ref) : getDocs(ref));
  return snapshot.docs.filter(item => name !== 'courses' || item.id !== '__catalog_initialized').map((item) => ({ ...item.data(), id: item.id }));
}

async function loadDatabase(fromServer = false): Promise<Database> {
  const [rawCourses, rawStudents, rawEnrollments, rawCharges] = await Promise.all(
    COLLECTIONS.map(name => readCollection(name, fromServer)),
  );
  const courses = rawCourses.map(item => normalizeCourse(item, item.id));
  const charges = rawCharges.map(item => normalizeCharge(item, item.id));
  const students = rawStudents.map(item => normalizeStudent(item, item.id));
  const enrollments = rawEnrollments.map(item => normalizeEnrollment(item, item.id, courses, charges));
  return { ...emptyDatabase(), courses, students, enrollments, charges };
}

export const repository = {
  async load(): Promise<Database> {
    await seedCatalog();
    return loadDatabase();
  },

  // La exportación de Tesorería consulta el servidor y no escribe registros.
  async loadForExport(): Promise<Database> {
    return loadDatabase(true);
  },

  async cleanSummerFees(previous: Database): Promise<Database> {
    const cleanup = summerCleanup(previous);
    const changes = [
      ...cleanup.courses.map(item => ({ name: 'courses' as const, item })),
      ...cleanup.enrollments.map(item => ({ name: 'enrollments' as const, item })),
    ];
    if (changes.length + cleanup.unpaid.length > 500) throw new Error('La limpieza supera el límite de 500 cambios. No se modificó ningún registro.');
    if (changes.length || cleanup.unpaid.length) {
      // Solo se actúa tras confirmar. Las lecturas transaccionales impiden borrar
      // una cuota que recibió un pago desde otra sesión después de abrir el panel.
      await runTransaction(firestore, async transaction => {
        const refs = changes.map(({ name, item }) => doc(firestore, name, item.id));
        const chargeRefs = cleanup.unpaid.map(item => doc(firestore, 'charges', item.id));
        const snapshots = await Promise.all([...refs, ...chargeRefs].map(ref => transaction.get(ref)));
        const changed = () => new Error('Los registros cambiaron desde otra sesión. Recargá antes de aplicar la limpieza.');
        changes.forEach(({ name, item }, i) => {
          const snapshot = snapshots[i];
          if (!snapshot.exists()) throw changed();
          const live = name === 'courses' ? normalizeCourse(snapshot.data(), item.id) : normalizeEnrollment(snapshot.data(), item.id, previous.courses, previous.charges);
          if (JSON.stringify(live.referenceMonths) !== JSON.stringify(item.referenceMonths)) throw changed();
        });
        cleanup.unpaid.forEach((item, i) => {
          const snapshot = snapshots[changes.length + i];
          if (!snapshot.exists()) throw changed();
          const live = normalizeCharge(snapshot.data(), item.id);
          if (!isSummerMonthlyCharge(live) || live.paidAmount !== 0 || live.period !== item.period || live.enrollmentId !== item.enrollmentId || live.amount !== item.amount) throw changed();
        });
        changes.forEach(({ item }, i) => transaction.update(refs[i], { referenceMonths: cooperadoraMonths(item.referenceMonths) }));
        chargeRefs.forEach(ref => transaction.delete(ref));
      });
    }
    const removed = new Set(cleanup.unpaid.map(item => item.id));
    const courseIds = new Set(cleanup.courses.map(item => item.id));
    const enrollmentIds = new Set(cleanup.enrollments.map(item => item.id));
    return {
      ...previous,
      courses: previous.courses.map(c => courseIds.has(c.id) ? { ...c, referenceMonths: cooperadoraMonths(c.referenceMonths) } : c),
      enrollments: previous.enrollments.map(e => enrollmentIds.has(e.id) ? { ...e, referenceMonths: cooperadoraMonths(e.referenceMonths) } : e),
      charges: previous.charges.filter(c => !removed.has(c.id)),
    };
  },

  async save(next: Database, previous: Database): Promise<void> {
    const normalized: Database = {
      ...emptyDatabase(),
      ...next,
      courses: next.courses.map((course) => ({ ...course, monthlyAmount: Number(course.monthlyAmount || 0), referenceMonths: [...new Set(course.referenceMonths)].sort((a, b) => a - b) })),
      students: next.students.map((student) => ({ ...student, firstName: student.firstName.trim(), lastName: student.lastName.trim(), dni: student.dni.trim(), phone: student.phone.trim() })),
      enrollments: next.enrollments.map((enrollment) => ({ ...enrollment, referenceMonths: [...new Set(enrollment.referenceMonths)].sort((a, b) => a - b) })),
      charges: next.charges.map((charge) => ({ ...charge, paidAmount: Math.max(0, Math.min(Number(charge.amount || 0), Number(charge.paidAmount || 0))), ...(charge.paymentBreakdown ? { paymentBreakdown: normalizePaymentBreakdown(charge.amount, charge.paidAmount, charge.paymentBreakdown) } : {}) })),
    };
    const batch = writeBatch(firestore);
    let count = 0;
    for (const name of COLLECTIONS) {
      const before = new Map(previous[name].map(item => [item.id, JSON.stringify(item)]));
      const after = new Set(normalized[name].map(item => item.id));
      for (const item of previous[name]) {
        if (!after.has(item.id)) { batch.delete(doc(firestore, name, item.id)); count++; }
      }
      for (const item of normalized[name]) {
        if (before.get(item.id) !== JSON.stringify(item)) {
          batch.set(doc(firestore, name, item.id), JSON.parse(JSON.stringify(item))); count++;
        }
      }
    }
    if (count > 500) throw new Error('La operación supera el límite de 500 registros. No se guardó ningún cambio.');
    if (count) await batch.commit();
  },
};
