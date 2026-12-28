import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  runTransaction,
  type DocumentData,
} from 'firebase/firestore';
import { firestore } from '../lib/firebase';
import { emptyDatabase, uid, normalizePaymentBreakdown, cooperadoraMonths, isSummerMonthlyCharge, summerCleanup, type Database, type Course, type Student, type Enrollment, type Charge } from '../domain/model';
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

const marker = () => doc(firestore, 'courses', '__catalog_initialized');
export class DataConflictError extends Error {
  constructor() { super('Los datos cambiaron en otra sesión. Recargá la información antes de volver a guardar.'); }
}
const revisionOf = (data?: DocumentData) => String(data?.revision ?? '');

async function seedCatalog() {
  if ((await getDocFromServer(marker())).exists()) return;
  const snapshot = await getDocsFromServer(collection(firestore, 'courses'));
  await runTransaction(firestore, async transaction => {
    if ((await transaction.get(marker())).exists()) return;
    if (snapshot.empty) INITIAL_COURSES.forEach(course => transaction.set(doc(firestore, 'courses', course.id), course));
    transaction.set(marker(), { initialized: true, revision: uid() });
  });
}

async function readCollection(name: CollectionName) {
  const snapshot = await getDocsFromServer(collection(firestore, name));
  return snapshot.docs.filter(item => name !== 'courses' || item.id !== '__catalog_initialized').map(item => ({ ...item.data(), id: item.id }));
}

async function loadDatabase(): Promise<Database> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const revision = revisionOf((await getDocFromServer(marker())).data());
    const [rawCourses, rawStudents, rawEnrollments, rawCharges] = await Promise.all(COLLECTIONS.map(readCollection));
    if (revision !== revisionOf((await getDocFromServer(marker())).data())) continue;
    const courses = rawCourses.map(item => normalizeCourse(item, item.id));
    const charges = rawCharges.map(item => normalizeCharge(item, item.id));
    const students = rawStudents.map(item => normalizeStudent(item, item.id));
    const enrollments = rawEnrollments.map(item => normalizeEnrollment(item, item.id, courses, charges));
    return { ...emptyDatabase(), courses, students, enrollments, charges, revision };
  }
  throw new DataConflictError();
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
}
function normalizeRecord(name: CollectionName, data: DocumentData, id: string, previous: Database) {
  switch (name) {
    case 'courses': return normalizeCourse(data, id);
    case 'students': return normalizeStudent(data, id);
    case 'enrollments': return normalizeEnrollment(data, id, previous.courses, previous.charges);
    case 'charges': return normalizeCharge(data, id);
  }
}

export const repository = {
  async load(): Promise<Database> {
    await seedCatalog();
    return loadDatabase();
  },

  // La exportación de Tesorería consulta el servidor y no escribe registros.
  async loadForExport(): Promise<Database> {
    return loadDatabase();
  },

  async cleanSummerFees(previous: Database): Promise<Database> {
    const cleanup = summerCleanup(previous);
    const changes = [
      ...cleanup.courses.map(item => ({ name: 'courses' as const, item })),
      ...cleanup.enrollments.map(item => ({ name: 'enrollments' as const, item })),
    ];
    let revision = previous.revision ?? '';
    if (changes.length + cleanup.unpaid.length > 499) throw new Error('La limpieza supera el límite de 500 cambios. No se modificó ningún registro.');
    if (changes.length || cleanup.unpaid.length) {
      // Solo se actúa tras confirmar. Las lecturas transaccionales impiden borrar
      // una cuota que recibió un pago desde otra sesión después de abrir el panel.
      revision = uid();
      await runTransaction(firestore, async transaction => {
        if (revisionOf((await transaction.get(marker())).data()) !== (previous.revision ?? '')) throw new DataConflictError();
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
        transaction.set(marker(), { initialized: true, revision }, { merge: true });
      });
    }
    const removed = new Set(cleanup.unpaid.map(item => item.id));
    const courseIds = new Set(cleanup.courses.map(item => item.id));
    const enrollmentIds = new Set(cleanup.enrollments.map(item => item.id));
    return {
      ...previous,
      revision,
      courses: previous.courses.map(c => courseIds.has(c.id) ? { ...c, referenceMonths: cooperadoraMonths(c.referenceMonths) } : c),
      enrollments: previous.enrollments.map(e => enrollmentIds.has(e.id) ? { ...e, referenceMonths: cooperadoraMonths(e.referenceMonths) } : e),
      charges: previous.charges.filter(c => !removed.has(c.id)),
    };
  },

  async save(next: Database, previous: Database): Promise<Database> {
    const normalized: Database = {
      ...emptyDatabase(),
      ...next,
      courses: next.courses.map((course) => ({ ...course, monthlyAmount: Number(course.monthlyAmount || 0), referenceMonths: [...new Set(course.referenceMonths)].sort((a, b) => a - b) })),
      students: next.students.map((student) => ({ ...student, firstName: student.firstName.trim(), lastName: student.lastName.trim(), dni: student.dni.trim(), phone: student.phone.trim() })),
      enrollments: next.enrollments.map((enrollment) => ({ ...enrollment, referenceMonths: [...new Set(enrollment.referenceMonths)].sort((a, b) => a - b) })),
      charges: next.charges.map((charge) => ({ ...charge, kind: charge.kind ?? 'monthly', paidAmount: Math.max(0, Math.min(Number(charge.amount || 0), Number(charge.paidAmount || 0))), ...(charge.paymentBreakdown ? { paymentBreakdown: normalizePaymentBreakdown(charge.amount, charge.paidAmount, charge.paymentBreakdown) } : {}) })),
    };
    const changes: { name: CollectionName; id: string; before?: Course | Student | Enrollment | Charge; after?: Course | Student | Enrollment | Charge }[] = [];
    for (const name of COLLECTIONS) {
      const before = new Map<string, Course | Student | Enrollment | Charge>(previous[name].map(item => [item.id, item]));
      const originals = new Map<string, Course | Student | Enrollment | Charge>(next[name].map(item => [item.id, item]));
      const after = new Set(normalized[name].map(item => item.id));
      for (const item of previous[name]) {
        if (!after.has(item.id)) changes.push({ name, id: item.id, before: item });
      }
      for (const item of normalized[name]) {
        const old = before.get(item.id);
        const original = originals.get(item.id);
        if (canonical(old) === canonical(original)) continue;
        if (canonical(old) !== canonical(item)) changes.push({ name, id: item.id, before: old, after: item });
      }
    }
    for (const name of COLLECTIONS) {
      const changed = new Set(changes.filter(change => change.name === name).map(change => change.id));
      const before = new Map(previous[name].map(item => [item.id, item]));
      const records = normalized[name] as (Course | Student | Enrollment | Charge)[];
      for (let i = 0; i < records.length; i++) if (!changed.has(records[i].id) && before.has(records[i].id)) records[i] = before.get(records[i].id)!;
    }
    if (changes.length > 499) throw new Error('La operación supera el límite de 499 registros. No se guardó ningún cambio.');
    if (!changes.length) return previous;
    const revision = uid();
    await runTransaction(firestore, async transaction => {
      const current = await transaction.get(marker());
      if (revisionOf(current.data()) !== (previous.revision ?? '')) throw new DataConflictError();
      const refs = changes.map(change => doc(firestore, change.name, change.id));
      const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
      changes.forEach((change, i) => {
        const snapshot = snapshots[i];
        if (snapshot.exists() !== Boolean(change.before)) throw new DataConflictError();
        if (snapshot.exists() && canonical(normalizeRecord(change.name, snapshot.data(), change.id, previous)) !== canonical(change.before)) throw new DataConflictError();
      });
      changes.forEach((change, i) => {
        if (change.after) transaction.set(refs[i], JSON.parse(JSON.stringify(change.after)), { merge: true });
        else transaction.delete(refs[i]);
      });
      transaction.set(marker(), { initialized: true, revision }, { merge: true });
    });
    return { ...normalized, revision };
  },
};
