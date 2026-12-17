import ExcelJS from 'exceljs';
import { type Database, type Charge, type Enrollment, type Student, round, paymentMethodLabel, sumPaymentBreakdown, monthsLabel, monthLabel, today, isSummerMonthlyCharge } from '../domain/model';

type Cell = string | number;
type Column = { label: string; width: number; format?: 'money' | 'percent' | 'text'; hidden?: boolean };
type Totals = { total: number; paid: number; pending: number };

const navy = 'FF173B63';
const blue = 'FF245685';
const currency = '"$" #,##0.00;[Red]("$" #,##0.00)';
const col = (label: string, width = 20, format?: Column['format']): Column => ({ label, width, format });
const moneyCol = (label: string) => col(label, 17, 'money');
const hiddenId = (label: string): Column => ({ ...col(label, 38, 'text'), hidden: true });
const count = (values: string[]) => new Set(values).size;
const excelString = (value: string) => '"' + value.replace(/"/g, '""') + '"';
const sheetLink = (tab: string, label = tab) => ({
  formula: 'HYPERLINK(' + excelString("#'" + tab.replace(/'/g, "''") + "'!A1") + ',' + excelString(label) + ')',
  result: label,
});

const compare = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true });
const name = (student?: Student) => student ? [student.lastName, student.firstName].filter(Boolean).join(', ') : 'Alumno sin ficha';
const sum = (charges: Charge[]): Totals => {
  let total = 0, paid = 0;
  for (const charge of charges) {
    const amount = Math.max(0, charge.amount || 0);
    total += amount;
    paid += round(Math.max(0, Math.min(amount, charge.paidAmount || 0)));
  }
  return { total: round(total), paid: round(paid), pending: round(Math.max(0, round(total) - round(paid))) };
};
const financialColumns = [moneyCol('Total a cobrar'), moneyCol('Pagado'), moneyCol('Pendiente')];
const methodColumns = [moneyCol('Efectivo'), moneyCol('Transferencia'), moneyCol('Sin especificar')];
const methodAmounts = (charges: Charge[]) => {
  const p = sumPaymentBreakdown(charges);
  return [p.cash, p.transfer, p.unspecified];
};

const financial = (charges: Charge[]) => {
  const { total, paid, pending } = sum(charges);
  return [total, paid, pending];
};
const paymentState = (charges: Charge[]) => {
  const { total, paid, pending } = sum(charges);
  return !charges.length ? 'Sin cuotas' : total === 0 ? 'Sin importe' : pending === 0 ? 'Pagado' : paid > 0 ? 'Parcial' : 'Impago';
};
function indexBy<T>(items: T[], key: (item: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    const group = map.get(id);
    if (group) group.push(item); else map.set(id, [item]);
  }
  return map;
}
function addTable(book: ExcelJS.Workbook, tab: string, title: string, note: string, columns: Column[], rows: Cell[][]) {
  const sheet = book.addWorksheet(tab, {
    views: [{ state: 'frozen', ySplit: 4, activeCell: 'A5', showGridLines: false, zoomScale: 90 }],
    properties: { defaultRowHeight: 29, tabColor: { argb: blue } },
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:4' },
  });
  columns.forEach((c, i) => { sheet.getColumn(i + 1).width = c.width + (c.hidden ? 0 : 3); sheet.getColumn(i + 1).hidden = !!c.hidden; });
  const lastVisible = columns.filter(c => !c.hidden).length;
  sheet.mergeCells(1, 1, 1, lastVisible);
  sheet.getCell('A1').value = title;
  sheet.getCell('A1').font = { name: 'Calibri', size: 18, bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  sheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };
  sheet.getRow(1).height = 43;
  sheet.mergeCells(2, 1, 2, lastVisible);
  sheet.getCell('A2').value = note;
  sheet.getCell('A2').font = { name: 'Calibri', size: 11, color: { argb: 'FF52647B' } };
  sheet.getCell('A2').alignment = { vertical: 'middle', wrapText: true, horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 44;
  const header = sheet.getRow(4);
  header.values = columns.map(c => c.label);
  header.height = 41;
  header.eachCell(cell => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: blue } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };
  });
  for (const values of rows) {
    const row = sheet.addRow(values);
    let lines = 1;
    row.eachCell({ includeEmpty: true }, (cell, i) => {
      const c = columns[i - 1];
      cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF25364B' } };
      cell.alignment = { vertical: 'middle', wrapText: typeof cell.value === 'string', horizontal: typeof cell.value === 'number' ? 'right' : 'left', indent: 1 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: row.number % 2 === 0 ? 'FFF0F5FA' : 'FFFFFFFF' } };
      if (c.format === 'money') cell.numFmt = currency;
      if (c.format === 'percent') cell.numFmt = '0.0%';
      if (c.format === 'text') cell.numFmt = '@';
      if (!c.hidden && typeof cell.value === 'string') lines = Math.max(lines, cell.value.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / Math.max(1, c.width - 3))), 0));
      if (c.label.toLowerCase().includes('pendiente') && typeof cell.value === 'number' && cell.value > 0) {
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF9B2C2C' } };
      }
      if (c.label === 'Estado de pago') {
        const color = cell.value === 'Pagado' ? 'FF17634A' : cell.value === 'Parcial' ? 'FF92610E' : cell.value === 'Impago' ? 'FF9B2C2C' : 'FF52647B';
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: color } };
      }
    });
    row.height = Math.max(32, Math.min(400, lines * 17 + 13));
  }
  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(4, sheet.rowCount), column: lastVisible } };
  return sheet;
}

export function buildStudentWorkbook(db: Database, exportedAt = new Date()) {
  const book = new ExcelJS.Workbook();
  book.creator = 'CECLA Gestión';
  book.created = exportedAt;
  book.subject = 'Estado de alumnos, inscripciones y cuotas';
  const asOf = exportedAt.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
  const snapshot = 'Todos los ciclos · Importes en pesos argentinos (ARS). Pendiente = importe registrado menos lo pagado; incluye cuotas futuras.';
  const students = new Map(db.students.map(s => [s.id, s]));
  const courses = new Map(db.courses.map(c => [c.id, c]));
  const enrollments = new Map(db.enrollments.map(e => [e.id, e]));
  const byStudent = indexBy(db.enrollments, e => e.studentId);
  const byEnrollment = indexBy(db.charges, c => c.enrollmentId);
  const chargesOf = (items: Enrollment[]) => items.flatMap(e => byEnrollment.get(e.id) ?? []);
  const courseName = (id: string) => courses.get(id)?.name || 'Curso sin ficha';
  const sortedStudents = db.students.slice().sort((a,b) => compare(name(a), name(b)) || compare(a.dni,b.dni));
  const sortedEnrollments = db.enrollments.slice().sort((a,b) => compare(courseName(a.courseId),courseName(b.courseId)) || a.year-b.year || compare(name(students.get(a.studentId)), name(students.get(b.studentId))));
  const missingEnrollment = db.charges.filter(c => !enrollments.has(c.enrollmentId));
  const missingStudent = db.enrollments.filter(e => !students.has(e.studentId));
  const missingCourse = db.enrollments.filter(e => !courses.has(e.courseId));
  const reg = db.charges.filter(c => c.kind === 'registration');
  const monthly = db.charges.filter(c => c.kind !== 'registration');
  // El período de referencia no es una fecha de vencimiento.
  const exportMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit' }).formatToParts(exportedAt);
  const currentPeriod = exportMonth.find(p => p.type === 'year')!.value + '-' + exportMonth.find(p => p.type === 'month')!.value;
  const periodType = (c: Charge) => c.kind === 'registration' ? 'Inscripción' : !/^\d{4}-(0[1-9]|1[0-2])$/.test(c.period) ? 'Sin período válido' : c.period > currentPeriod ? 'Mes futuro' : 'Mes actual o anterior';
  const pending = db.charges.filter(c => sum([c]).pending > 0);
  const future = pending.filter(c => periodType(c) === 'Mes futuro');
  const summaryRows: Cell[][] = [
    ['TOTAL GENERAL', db.charges.length, ...financial(db.charges)],
    ['Inscripciones (pago único)', reg.length, ...financial(reg)],
    ['Cuotas de Cooperadora', monthly.length, ...financial(monthly)],
    ['Pendiente de meses futuros (incluido arriba)', future.length, '', '', sum(future).pending],
    ['Alumnos registrados', db.students.length, '', '', ''],
    ['Alumnos con saldo pendiente', db.students.filter(s => sum(chargesOf(byStudent.get(s.id) ?? [])).pending > 0).length, '', '', ''],
    ['Alumnos sin cursos', db.students.filter(s => !byStudent.get(s.id)?.length).length, '', '', ''],
    ['Inscripciones a cursos (todas)', db.enrollments.length, '', '', ''],
    ['Cursos activos', db.courses.filter(c => c.active).length, '', '', ''],
  ];
  const methods = sumPaymentBreakdown(db.charges);
  summaryRows.push(['Pagado en efectivo (incluido en total)', '', '', methods.cash, ''], ['Pagado por transferencia (incluido en total)', '', '', methods.transfer, ''], ['Pagado sin especificar (histórico)', '', '', methods.unspecified, '']);
  if (missingEnrollment.length || missingStudent.length || missingCourse.length) {
    summaryRows.push(['Registros con datos faltantes (ver detalle)', missingEnrollment.length + count([...missingStudent, ...missingCourse].map(e => e.id)), '', '', '']);
  }
  const summary = addTable(book, 'Resumen', 'CECLA · Resumen de Tesorería', 'Exportación: ' + asOf + ' · ' + snapshot,
    [col('Concepto', 49), col('Cantidad', 15), ...financialColumns], summaryRows);
  summary.getRow(5).eachCell(cell => {
    cell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: navy } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCEBF8' } };
  });

  const identityCols = [col('Alumno (apellido y nombre)', 31), col('DNI', 14, 'text'), col('Teléfono', 18, 'text')];
  const identity = (s?: Student): Cell[] => [name(s), s?.dni ?? '', s?.phone ?? ''];
  addTable(book, 'Alumnos', 'Alumnos · situación individual',
    'Una fila por ficha, aunque curse varias capacitaciones. Incluye alumnos sin cursos. ' + snapshot,
    [...identityCols, col('Cursos y ciclos', 42), ...financialColumns, col('Estado de pago', 16), ...methodColumns, hiddenId('ID alumno')],
    sortedStudents.map(s => {
      const list = (byStudent.get(s.id) ?? []).slice().sort((a,b) => compare(courseName(a.courseId),courseName(b.courseId)) || a.year-b.year);
      const charges = chargesOf(list);
      const names = list.map(e => courseName(e.courseId) + ' (' + e.year + ')' + (e.active ? '' : ' [inactiva]')).join('\n');
      return [...identity(s), names || 'Sin curso', ...financial(charges), paymentState(charges), ...methodAmounts(charges), s.id];
    }));

  // Agrupar por curso y ciclo: no mezclar saldos de ciclos académicos distintos.
  const groupKey = (courseId: string, year: number) => JSON.stringify([courseId, year]);
  const courseGroups = indexBy(sortedEnrollments, e => groupKey(e.courseId, e.year));
  for (const c of db.courses) {
    const key = groupKey(c.id, c.year);
    if (!courseGroups.has(key)) courseGroups.set(key, []);
  }
  // Una pestaña por curso (todos sus ciclos), con nombres cortos y únicos.
  const courseIds = [...new Set([...db.courses.map(c => c.id), ...db.enrollments.map(e => e.courseId)])]
    .sort((a,b) => compare(courseName(a),courseName(b)) || compare(a,b));
  const courseTabs = new Map(courseIds.map((id,i) => {
    const safe = courseName(id).replace(/[\\/*?:\[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g,'');
    return [id, (`C${String(i+1).padStart(2,'0')} - ` + safe).slice(0,31).replace(/'+$/,'')];
  }));
  const courseRows: Cell[][] = [...courseGroups.entries()].map(([key,list]) => {
    const [id, year] = JSON.parse(key) as [string,number];
    const c = courses.get(id);
    return [courseName(id), year, c?.teacher ?? '', count(list.map(e => e.studentId)), ...financial(chargesOf(list)), c ? c.active ? 'Activo' : 'Archivado' : 'Sin ficha', courseTabs.get(id)!, ...methodAmounts(chargesOf(list)), id];
  }).sort((a,b) => compare(String(a[0]),String(b[0])) || Number(a[1])-Number(b[1]));
  if (missingEnrollment.length) courseRows.push(['Sin inscripción asociada', '', '', 0, ...financial(missingEnrollment), 'Revisar', 'Pagos y cuotas', ...methodAmounts(missingEnrollment), '']);
  const courseSummary = addTable(book, 'Cursos', 'Cursos · balance por ciclo',
    'Los alumnos pueden figurar en varios cursos. Abrí la hoja individual desde la columna Hoja del curso. ' + snapshot,
    [col('Curso', 42), col('Ciclo', 10), col('Docente', 29), col('Alumnos vinculados', 17), ...financialColumns, col('Estado curso', 16), col('Hoja del curso', 34), ...methodColumns, hiddenId('ID curso')], courseRows);
  for (let i = 0; i < courseRows.length; i++) {
    const tabName = String(courseRows[i][8]);
    const target = courseSummary.getCell(i + 5, 9);
    target.value = sheetLink(tabName);
    target.font = { name: 'Calibri', size: 11, bold: true, underline: true, color: { argb: blue } };
  }

  addTable(book, 'Alumnos por curso', 'Alumnos por curso · inscripciones',
    'Una fila por inscripción. Ordenado por curso, ciclo y apellido. Incluye inscripciones inactivas.',
    [col('Curso', 38), col('Ciclo', 10), ...identityCols.slice(0,2), col('Inscripción', 15), col('Estado inscripción', 16),
      moneyCol('Cuota mensual'), ...financialColumns, col('Meses de referencia', 35), col('Estado de pago',16), ...methodColumns, hiddenId('ID alumno'), hiddenId('ID inscripción'), hiddenId('ID curso')],
    sortedEnrollments.map(e => {
      const s = students.get(e.studentId);
      const charges = byEnrollment.get(e.id) ?? [];
      return [courseName(e.courseId), e.year, name(s), s?.dni ?? '', e.date, e.active ? 'Activa' : 'Inactiva', e.monthlyAmount,
        ...financial(charges), monthsLabel(e.referenceMonths) || 'Sin definir', paymentState(charges), ...methodAmounts(charges), e.studentId, e.id, e.courseId];
    }));

  const sortedCharges = db.charges.slice().sort((a,b) => {
    const ea = enrollments.get(a.enrollmentId), eb = enrollments.get(b.enrollmentId);
    return compare(ea ? courseName(ea.courseId) : 'Sin inscripción', eb ? courseName(eb.courseId) : 'Sin inscripción') ||
      (ea?.year ?? 0)-(eb?.year ?? 0) || compare(name(students.get(ea?.studentId ?? '')),name(students.get(eb?.studentId ?? ''))) ||
      compare(students.get(ea?.studentId ?? '')?.dni ?? '',students.get(eb?.studentId ?? '')?.dni ?? '') ||
      Number(a.kind !== 'registration') - Number(b.kind !== 'registration') || compare(a.period,b.period);
  });
  const detailCols = [col('Curso', 35), col('Ciclo', 10), col('Alumno (apellido y nombre)', 29), col('DNI', 14, 'text'),
    col('Concepto', 16), col('Período', 23, 'text'), ...financialColumns, col('Estado de pago',16), col('Forma de pago', 30), ...methodColumns,
    col('Referencia del período', 23), col('Observaciones', 32), hiddenId('Última actualización'), hiddenId('Descripción original'), hiddenId('ID inscripción'), hiddenId('ID registro')];
  const detailRow = (c: Charge): Cell[] => {
    const e = enrollments.get(c.enrollmentId);
    const s = students.get(e?.studentId ?? '');
    const notes = [!e ? 'Sin inscripción asociada' : !s ? 'Sin ficha de alumno' : '', e && !courses.has(e.courseId) ? 'Sin ficha de curso' : '', isSummerMonthlyCharge(c) ? 'Registro histórico enero/febrero' : ''].filter(Boolean).join(' · ');
    return [e ? courseName(e.courseId) : 'Sin inscripción', e?.year ?? '', name(s), s?.dni ?? '',
      c.kind === 'registration' ? 'Inscripción' : 'Cooperadora', /^\d{4}-(0[1-9]|1[0-2])$/.test(c.period) ? c.period + ' · ' + monthLabel(c.period).split(' ')[0] : c.period, ...financial([c]), paymentState([c]), paymentMethodLabel(c), ...methodAmounts([c]), periodType(c), notes, c.updatedAt ?? '', c.label, c.enrollmentId, c.id];
  };
  addTable(book, 'Pagos y cuotas', 'Pagos y cuotas · detalle completo',
    'Una fila por concepto. Pagado es el importe acumulado registrado, no un movimiento de caja. Los datos técnicos están en columnas ocultas; la actualización no equivale a fecha de pago.',
    detailCols, sortedCharges.map(detailRow));
  addTable(book, 'Pendientes', 'Pendientes · saldos por cobrar',
    'Solo conceptos con saldo positivo. Mes futuro / actual / anterior refiere al período de referencia, no a un vencimiento confirmado.',
    detailCols, sortedCharges.filter(c => sum([c]).pending > 0).map(detailRow));

  const enrollmentByCourse = indexBy(sortedEnrollments, e => e.courseId);
  const formatMoney = (amount: number) => amount.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  for (const id of courseIds) {
    const course = courses.get(id);
    const list = enrollmentByCourse.get(id) ?? [];
    const b = sum(chargesOf(list));
    // Las primeras seis columnas concentran los datos que consulta Tesorería.
    const sheet = addTable(book, courseTabs.get(id)!, courseName(id),
      `${course?.teacher ? 'Docente: ' + course.teacher + ' · ' : ''}Alumnos: ${count(list.map(e => e.studentId))} · Total: ${formatMoney(b.total)} · Pagado: ${formatMoney(b.paid)} · Pendiente: ${formatMoney(b.pending)}. Incluye todos los ciclos.`,
      [...identityCols.slice(0,2), ...financialColumns, col('Estado de pago', 16), col('Ciclo', 11), col('Teléfono', 18, 'text'),
       col('Inscripción', 16), col('Estado inscripción', 18), moneyCol('Cuota mensual'), col('Meses de referencia', 37), ...methodColumns, hiddenId('ID alumno'), hiddenId('ID inscripción')],
      list.map(e => {
        const s = students.get(e.studentId);
        const charges = byEnrollment.get(e.id) ?? [];
        return [name(s), s?.dni ?? '', ...financial(charges), paymentState(charges), e.year, s?.phone ?? '', e.date, e.active ? 'Activa' : 'Inactiva',
          e.monthlyAmount, monthsLabel(e.referenceMonths) || 'Sin definir', ...methodAmounts(charges), e.studentId, e.id];
      }));
    // Volver al resumen por curso con un vínculo interno.
    const back = sheet.getCell('A3');
    back.value = sheetLink('Cursos', 'Volver a Cursos');
    back.font = { name: 'Calibri', size: 11, underline: true, color: { argb: blue } };
    back.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(3).height = 26;
  }

  return book;
}

export async function downloadStudentWorkbook(db: Database) {
  const book = buildStudentWorkbook(db);
  const buffer = await book.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `CECLA-Alumnos-Tesoreria-${today()}.xlsx`;
  document.body.appendChild(anchor);
  try { anchor.click(); } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}
