export type Course = {
  id: string;
  name: string;
  area: string;
  teacher: string;
  year: number;
  hours: number;
  period: string;
  monthlyAmount: number;
  referenceMonths: number[];
  active: boolean;
};

export type Student = {
  id: string;
  firstName: string;
  lastName: string;
  dni: string;
  phone: string;
};

export type Enrollment = {
  id: string;
  studentId: string;
  courseId: string;
  year: number;
  date: string;
  active: boolean;
  referenceMonths: number[];
  monthlyAmount: number;
};

/** Importes acumulados por forma de pago; unspecified preserva pagos históricos. */
export type PaymentBreakdown = { cash: number; transfer: number; unspecified: number };

/** Each document represents one monthly amount for one student's enrollment. */
export type Charge = {
  id: string;
  enrollmentId: string;
  kind?: 'monthly' | 'registration';
  period: string; // YYYY-MM (mes de referencia o fecha de inscripción)
  label: string;
  amount: number;
  paidAmount: number;
  paymentBreakdown?: PaymentBreakdown;
  updatedAt?: string;
};

export type Database = {
  revision?: string;
  courses: Course[];
  students: Student[];
  enrollments: Enrollment[];
  charges: Charge[];
};

export const emptyDatabase = (): Database => ({ courses: [], students: [], enrollments: [], charges: [] });
export const uid = () => crypto.randomUUID();
export const today = () => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
export const money = (n: number) => new Intl.NumberFormat('es-AR', {
  style: 'currency', currency: 'ARS', maximumFractionDigits: 2,
}).format(n || 0);
export const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function normalizePaymentBreakdown(amount: number, paidAmount: number, raw?: unknown): PaymentBreakdown {
  const paid = round(Math.max(0, Math.min(Number(amount) || 0, Number(paidAmount) || 0)));
  if (!raw || typeof raw !== 'object') return { cash: 0, transfer: 0, unspecified: paid };
  const source = raw as Partial<PaymentBreakdown>;
  const cash = round(Number(source.cash ?? 0));
  const transfer = round(Number(source.transfer ?? 0));
  const unspecified = round(Number(source.unspecified ?? 0));
  if ([cash, transfer, unspecified].some(n => !Number.isFinite(n) || n < 0) || round(cash + transfer + unspecified) > paid) {
    return { cash: 0, transfer: 0, unspecified: paid };
  }
  return { cash: round(cash), transfer: round(transfer), unspecified: round(paid - round(cash) - round(transfer)) };
}
export const paymentBreakdownOf = (charge?: Charge): PaymentBreakdown =>
  charge ? normalizePaymentBreakdown(charge.amount, charge.paidAmount, charge.paymentBreakdown) : { cash: 0, transfer: 0, unspecified: 0 };

export function sumPaymentBreakdown(charges: Charge[]): PaymentBreakdown {
  const result = charges.reduce((acc, charge) => {
    const p = paymentBreakdownOf(charge);
    return { cash: round(acc.cash + p.cash), transfer: round(acc.transfer + p.transfer), unspecified: round(acc.unspecified + p.unspecified) };
  }, { cash: 0, transfer: 0, unspecified: 0 });
  return result;
}
export function paymentMethodLabel(charge: Charge): string {
  const p = paymentBreakdownOf(charge);
  return [p.cash > 0 ? 'Efectivo' : '', p.transfer > 0 ? 'Transferencia' : '', p.unspecified > 0 ? 'Sin especificar' : ''].filter(Boolean).join(' + ') || '—';
}
export function paymentMethodDescription(charge: Charge): string {
  const p = paymentBreakdownOf(charge);
  return [p.cash > 0 ? 'Efectivo: ' + money(p.cash) : '', p.transfer > 0 ? 'Transferencia: ' + money(p.transfer) : '', p.unspecified > 0 ? 'Sin especificar: ' + money(p.unspecified) : ''].filter(Boolean).join(' · ') || 'Sin pago';
}


export const MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
// Cooperadora: no se cobra cuota mensual en enero ni febrero.
export const cooperadoraMonths = (months: number[]) => [...new Set(months)].filter(month => Number.isInteger(month) && month >= 3 && month <= 12).sort((a,b) => a-b);
export const MONTH_OPTIONS = MONTHS.map((label, index) => ({ value: index + 1, label })).filter(option => option.value >= 3);
export const isSummerMonthlyCharge = (charge: Charge) => charge.kind !== 'registration' && /^\d{4}-(01|02)$/.test(charge.period);

/** Prepara una limpieza sin modificar inscripciones ni pagos históricos. */
export function summerCleanup(db: Database) {
  const courses = db.courses.filter(c => c.referenceMonths.some(m => m === 1 || m === 2));
  const enrollments = db.enrollments.filter(e => e.referenceMonths.some(m => m === 1 || m === 2));
  const unpaid = db.charges.filter(c => isSummerMonthlyCharge(c) && c.paidAmount === 0);
  const preserved = db.charges.filter(c => isSummerMonthlyCharge(c) && c.paidAmount !== 0);
  return { courses, enrollments, unpaid, preserved };
}
export const monthLabel = (period: string) => {
  const [year, month] = period.split('-').map(Number);
  if (!year || !month || month < 1 || month > 12) return period;
  return `${MONTHS[month - 1]} ${year}`;
};
export const monthsLabel = (months: number[]) => months.slice().sort((a, b) => a - b).map((month) => MONTHS[month - 1]).join(', ');

const nonnegative = (n: number) => Number.isFinite(n) ? Math.max(0, round(n)) : 0;
export const paidAmountOf = (charge?: Charge) => charge ? Math.min(nonnegative(charge.amount), nonnegative(charge.paidAmount)) : 0;

export function paidFor(_db: Database, chargeId: string, charges?: Charge[]) {
  return paidAmountOf((charges ?? _db.charges).find(item => item.id === chargeId));
}

export function balance(_db: Database, charges: Charge[]) {
  let total = 0, paid = 0, paidCount = 0, partialCount = 0, unpaidCount = 0;
  for (const charge of charges) {
    const amount = nonnegative(charge.amount);
    const received = paidAmountOf(charge);
    total += amount; paid += received;
    if (amount > 0) {
      if (received >= amount) paidCount++;
      else if (received > 0) partialCount++;
      else unpaidCount++;
    }
  }
  total = round(total); paid = round(paid);
  return { total, paid, pending: round(Math.max(0, total - paid)), rate: total ? paid / total * 100 : 0, paidCount, partialCount, unpaidCount };
}

export const courseCharges = (db: Database, courseId: string) => db.charges.filter((charge) =>
  db.enrollments.some((enrollment) => enrollment.id === charge.enrollmentId && enrollment.courseId === courseId),
);
export const studentCharges = (db: Database, studentId: string) => db.charges.filter((charge) =>
  db.enrollments.some((enrollment) => enrollment.id === charge.enrollmentId && enrollment.studentId === studentId),
);
export const enrollmentCharges = (db: Database, enrollmentId: string) => db.charges.filter((charge) => charge.enrollmentId === enrollmentId);

export function makeCharges(course: Course, enrollment: Enrollment): Charge[] {
  return cooperadoraMonths(enrollment.referenceMonths)
    .map((month) => {
      const period = `${enrollment.year ?? course.year}-${String(month).padStart(2, '0')}`;
      return {
        id: uid(),
        enrollmentId: enrollment.id,
        kind: 'monthly',
        period,
        label: monthLabel(period),
        amount: round(enrollment.monthlyAmount),
        paidAmount: 0,
      };
    });
}

export function status(_db: Database, charge: Charge) {
  const paid = paidAmountOf(charge);
  if (nonnegative(charge.amount) === 0) return 'Sin importe';
  if (charge.amount > 0 && paid >= charge.amount) return 'Pagada';
  if (paid > 0) return 'Pago parcial';
  return 'Impaga';
}

export const registrationCharges = (charges: Charge[]) => charges.filter(c => c.kind === 'registration');
export function makeRegistration(enrollment: Enrollment, amount = 10000, paidAmount = 0): Charge {
  return { id: `${enrollment.id}-registration`, enrollmentId: enrollment.id, kind: 'registration',
    period: /^\d{4}-\d{2}/.test(enrollment.date) ? enrollment.date.slice(0, 7) : today().slice(0, 7), label: 'Inscripción (única vez)', amount: round(amount), paidAmount: round(paidAmount) };
}
