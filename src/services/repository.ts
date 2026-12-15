import {
  collection,
  doc,
  getDocs,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { firestore } from '../lib/firebase';
import { emptyDatabase, type Database, type Course, type Student, type Enrollment, type Charge } from '../domain/model';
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
  const inferredMonths = oldCharges.map((charge) => Number(charge.period.slice(5, 7))).filter((month) => month >= 1 && month <= 12);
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
    label: String(data.label ?? period),
    amount: Number(data.amount ?? 0),
    paidAmount: Number(data.paidAmount ?? 0),
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
  };
}

async function seedCatalog() {
  const snapshot = await getDocs(collection(firestore, 'courses'));
  const existing = new Set(snapshot.docs.map((item) => item.id));
  const missing = INITIAL_COURSES.filter((course) => !existing.has(course.id));
  if (!missing.length) return;
  for (let index = 0; index < missing.length; index += 400) {
    const batch = writeBatch(firestore);
    missing.slice(index, index + 400).forEach((course) => batch.set(doc(firestore, 'courses', course.id), course));
    await batch.commit();
  }
}

async function readCollection(name: CollectionName) {
  const snapshot = await getDocs(collection(firestore, name));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

async function syncCollection(name: CollectionName, items: Array<{ id: string }>, previous: Array<{ id: string }>) {
  const nextIds = new Set(items.map((item) => item.id));
  const removedIds = previous.map((item) => item.id).filter((id) => !nextIds.has(id));
  const writes: Array<{ type: 'delete'; id: string } | { type: 'set'; id: string; data: { id: string } }> = [];
  removedIds.forEach((id) => writes.push({ type: 'delete', id }));
  items.forEach((item) => writes.push({ type: 'set', id: item.id, data: item }));

  for (let index = 0; index < writes.length; index += 400) {
    const batch = writeBatch(firestore);
    writes.slice(index, index + 400).forEach((write) => {
      const reference = doc(firestore, name, write.id);
      if (write.type === 'delete') batch.delete(reference);
      else batch.set(reference, write.data);
    });
    await batch.commit();
  }
}

export const repository = {
  async load(): Promise<Database> {
    await seedCatalog();
    const [rawCourses, rawStudents, rawEnrollments, rawCharges] = await Promise.all(
      COLLECTIONS.map((name) => readCollection(name)),
    );
    const courses = rawCourses.map((item) => normalizeCourse(item, item.id));
    const charges = rawCharges.map((item) => normalizeCharge(item, item.id));
    const students = rawStudents.map((item) => normalizeStudent(item, item.id));
    const enrollments = rawEnrollments.map((item) => normalizeEnrollment(item, item.id, courses, charges));
    return { ...emptyDatabase(), courses, students, enrollments, charges };
  },

  async save(next: Database, previous: Database): Promise<void> {
    const normalized: Database = {
      ...emptyDatabase(),
      ...next,
      courses: next.courses.map((course) => ({ ...course, monthlyAmount: Number(course.monthlyAmount || 0), referenceMonths: [...new Set(course.referenceMonths)].sort((a, b) => a - b) })),
      students: next.students.map((student) => ({ ...student, firstName: student.firstName.trim(), lastName: student.lastName.trim(), dni: student.dni.trim(), phone: student.phone.trim() })),
      enrollments: next.enrollments.map((enrollment) => ({ ...enrollment, referenceMonths: [...new Set(enrollment.referenceMonths)].sort((a, b) => a - b) })),
      charges: next.charges.map((charge) => ({ ...charge, paidAmount: Math.max(0, Math.min(Number(charge.amount || 0), Number(charge.paidAmount || 0))) })),
    };
    for (const name of COLLECTIONS) {
      await syncCollection(name, normalized[name] as Array<{ id: string }>, previous[name] as Array<{ id: string }>);
    }
  },
};
