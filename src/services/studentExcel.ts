import ExcelJS from 'exceljs';
import { type Database, type Charge, type Course, type Enrollment, type Student, round, monthsLabel, today, isSummerMonthlyCharge } from '../domain/model';

type Cell = string | number;
type Column = { label: string; width: number; format?: 'money' | 'percent' | 'text' };
type Totals = { total: number; paid: number; pending: number };

const navy = 'FF173B63';
const blue = 'FF245685';
const currency = '"$" #,##0.00;[Red]("$" #,##0.00)';
const col = (label: string, width = 20, format?: Column['format']): Column => ({ label, width, format });
const moneyCol = (label: string) => col(label, 19, 'money');
const count = (values: string[]) => new Set(values).size;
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
const parts = (charges: Charge[]) => {
  const registration = sum(charges.filter(c => c.kind === 'registration'));
  const monthly = sum(charges.filter(c => c.kind !== 'registration'));
  const all = sum(charges);
  return [registration.total, registration.paid, registration.pending, monthly.total, monthly.paid, monthly.pending, all.total, all.paid, all.pending];
};
const financialColumns = [
  moneyCol('Inscripción prevista'), moneyCol('Inscripción pagada'), moneyCol('Inscripción pendiente'),
  moneyCol('Cooperadora prevista'), moneyCol('Cooperadora pagada'), moneyCol('Cooperadora pendiente'),
  moneyCol('Total previsto'), moneyCol('Total pagado'), moneyCol('Saldo pendiente'),
];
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
    views: [{ state: 'frozen', ySplit: 4, activeCell: 'A5', showGridLines: false }],
    properties: { defaultRowHeight: 18, tabColor: { argb: blue } },
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:4' },
  });
  columns.forEach((c, i) => { sheet.getColumn(i + 1).width = c.width; });
  sheet.mergeCells(1, 1, 1, columns.length);
  sheet.getCell('A1').value = title;
  sheet.getCell('A1').font = { name: 'Calibri', size: 18, bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  sheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };
  sheet.getRow(1).height = 48;
  sheet.mergeCells(2, 1, 2, columns.length);
  sheet.getCell('A2').value = note;
  sheet.getCell('A2').font = { name: 'Calibri', size: 11, color: { argb: 'FF52647B' } };
  sheet.getCell('A2').alignment = { vertical: 'middle', wrapText: true };
  sheet.getRow(2).height = 36;
  const header = sheet.getRow(4);
  header.values = columns.map(c => c.label);
  header.height = 34;
  header.eachCell(cell => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: blue } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  for (const values of rows) {
    const row = sheet.addRow(values);
    let lines = 1;
    row.eachCell({ includeEmpty: true }, (cell, i) => {
      const c = columns[i - 1];
      cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF25364B' } };
      cell.alignment = { vertical: 'middle', wrapText: typeof cell.value === 'string', horizontal: typeof cell.value === 'number' ? 'right' : 'left' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: row.number % 2 === 0 ? 'FFF0F5FA' : 'FFFFFFFF' } };
      if (c.format === 'money') cell.numFmt = currency;
      if (c.format === 'percent') cell.numFmt = '0.0%';
      if (c.format === 'text') cell.numFmt = '@';
      if (typeof cell.value === 'string') lines = Math.max(lines, Math.ceil(cell.value.length / Math.max(1, c.width - 3)));
      if (c.label.toLowerCase().includes('pendiente') && typeof cell.value === 'number' && cell.value > 0) {
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF9B2C2C' } };
      }
      if (c.label === 'Estado de pago') {
        const color = cell.value === 'Pagada' ? 'FF17634A' : cell.value === 'Pago parcial' ? 'FF92610E' : 'FF9B2C2C';
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: color } };
      }
    });
    row.height = Math.max(19, Math.min(180, lines * 15 + 5));
  }
  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(4, sheet.rowCount), column: columns.length } };
  return sheet;
}

export function buildStudentWorkbook(db: Database, exportedAt = new Date()) {
  const book = new ExcelJS.Workbook();
  book.creator = 'CECLA Gestión';
  book.created = exportedAt;
  book.subject = 'Estado de alumnos, inscripciones y cuotas';
  const asOf = exportedAt.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
  const snapshot = 'Datos registrados al exportar. Importes en ARS. Saldo pendiente incluye todas las cuotas generadas impagas, incluso las de meses futuros.';
  const students = new Map(db.students.map(s => [s.id, s]));
  const courses = new Map(db.courses.map(c => [c.id, c]));
  const enrollments = new Map(db.enrollments.map(e => [e.id, e]));
  const byStudent = indexBy(db.enrollments, e => e.studentId);
  const byCourse = indexBy(db.enrollments, e => e.courseId);
  const byEnrollment = indexBy(db.charges, c => c.enrollmentId);
  const chargesOf = (items: Enrollment[]) => items.flatMap(e => byEnrollment.get(e.id) ?? []);
  const courseName = (id: string) => courses.get(id)?.name || ('Curso sin ficha: ' + id);
  const sortedStudents = db.students.slice().sort((a,b) => compare(name(a), name(b)) || compare(a.dni,b.dni));
  const sortedEnrollments = db.enrollments.slice().sort((a,b) => compare(courseName(a.courseId),courseName(b.courseId)) || a.year-b.year || compare(name(students.get(a.studentId)),name(students.get(b.studentId))));
  const missingEnrollment = db.charges.filter(c => !enrollments.has(c.enrollmentId));
  const missingStudent = db.enrollments.filter(e => !students.has(e.studentId));
  const missingCourse = db.enrollments.filter(e => !courses.has(e.courseId));
  const full = sum(db.charges);
  const reg = sum(db.charges.filter(c => c.kind === 'registration'));
  const monthly = sum(db.charges.filter(c => c.kind !== 'registration'));
  const allCourseIds = [...new Set([...db.courses.map(c => c.id), ...db.enrollments.map(e => e.courseId)])].sort((a,b) => compare(courseName(a),courseName(b)));
  const summaryCols = [col('Concepto', 40), col('Cantidad', 18), moneyCol('Total previsto'), moneyCol('Total pagado'), moneyCol('Saldo pendiente'), col('Detalle', 90)];
  const summaryRows: Cell[][] = [
    ['Total general', db.charges.length, full.total, full.paid, full.pending, 'Inscripciones y cuotas de todos los ciclos, incluidos los registros históricos.'],
    ['Inscripciones (pago único)', db.charges.filter(c => c.kind === 'registration').length, reg.total, reg.paid, reg.pending, 'Cantidad de conceptos de inscripción registrados.'],
    ['Cuotas de Cooperadora', db.charges.filter(c => c.kind !== 'registration').length, monthly.total, monthly.paid, monthly.pending, 'Cantidad de cuotas generadas.'],
    ['Alumnos únicos', db.students.length, '', '', '', 'Una ficha por ID. Un alumno puede cursar varias capacitaciones.'],
    ['Alumnos con saldo pendiente', db.students.filter(s => sum(chargesOf(byStudent.get(s.id) ?? [])).pending > 0).length, '', '', '', 'Cuenta alumnos, no inscripciones.'],
    ['Alumnos sin inscripción', db.students.filter(s => !byStudent.get(s.id)?.length).length, '', '', '', 'Fichas que no tienen cursos asociados.'],
    ['Inscripciones a cursos', db.enrollments.length, '', '', '', 'Incluye activas e inactivas.'],
    ['Cursos activos', db.courses.filter(c => c.active).length, '', '', '', 'Cursos habilitados en el sistema.'],
    ['Cuotas o inscripciones con saldo', db.charges.filter(c => sum([c]).pending > 0).length, '', '', '', 'Ver la hoja Pendientes. No representa necesariamente deuda vencida.'],
    ['Registros sin inscripción asociada', missingEnrollment.length, ...Object.values(sum(missingEnrollment)), 'Se incluyen en el total general y en Pagos y cuotas para revisión.'],
    ['Inscripciones sin ficha de alumno', missingStudent.length, ...Object.values(sum(chargesOf(missingStudent))), 'Se incluyen en el detalle por curso y por inscripción.'],
    ['Inscripciones sin ficha de curso', missingCourse.length, ...Object.values(sum(chargesOf(missingCourse))), 'Se incluyen en el resumen por curso como curso sin ficha. Las incidencias pueden coincidir.'],
  ];
  const summary = addTable(book, 'Resumen', 'CECLA N.º 111 · Informe de Tesorería', 'Exportado: ' + asOf + ' · ' + snapshot, summaryCols, summaryRows);
  summary.getRow(5).eachCell(cell => { cell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: navy } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCEBF8' } }; });

  const identityCols = [col('Apellido', 24), col('Nombre', 24), col('DNI', 16, 'text'), col('Teléfono', 20, 'text')];
  const identity = (student?: Student): Cell[] => student ? [student.lastName, student.firstName, student.dni, student.phone] : ['Alumno sin ficha','','',''];
  addTable(book, 'Alumnos', 'Alumnos · detalle consolidado', snapshot + ' Una fila por ficha; incluye alumnos sin inscripción.',
    [...identityCols, col('Cursos y ciclos', 56), col('Inscripciones', 17), ...financialColumns, col('ID alumno', 40, 'text')],
    sortedStudents.map(s => {
      const list = (byStudent.get(s.id) ?? []).slice().sort((a,b) => compare(courseName(a.courseId),courseName(b.courseId)) || a.year-b.year);
      return [...identity(s), list.map(e => courseName(e.courseId) + ' (' + e.year + ')' + (e.active ? '' : ' [inactiva]')).join(' · '), list.length, ...parts(chargesOf(list)), s.id];
    }));

  const courseTabs = new Map(allCourseIds.map((id, i) => {
    const safe = courseName(id).replace(/[\\/*?:\[\]]/g, ' ').replace(/\s+/g,' ').trim().replace(/^'+|'+$/g,'');
    return [id, (`C${String(i+1).padStart(2,'0')} - ` + safe).slice(0,31).replace(/'+$/,'')];
  }));
  const courseRows: Cell[][] = allCourseIds.map(id => {
    const course = courses.get(id);
    const list = byCourse.get(id) ?? [];
    return [courseName(id), course?.teacher ?? '', course?.area ?? '', course?.active === false ? 'Archivado' : course ? 'Activo' : 'Sin ficha', course?.year ?? '', count(list.map(e => e.studentId)), list.length, ...parts(chargesOf(list)), courseTabs.get(id)!];
  });
  if (missingEnrollment.length) courseRows.push(['Sin inscripción asociada','','','Revisar','',0,0,...parts(missingEnrollment),'Pagos y cuotas']);
  addTable(book, 'Cursos', 'Cursos · resumen financiero', snapshot + ' Los alumnos por curso pueden repetirse entre cursos; el total de alumnos únicos está en Resumen.',
    [col('Curso', 48), col('Docente', 30), col('Área', 30), col('Estado del curso', 20), col('Ciclo del catálogo', 18), col('Alumnos vinculados', 18), col('Inscripciones', 17), ...financialColumns, col('Hoja de detalle', 33)],
    courseRows);

  const enrollmentCols = [...identityCols, col('Curso', 48), col('Ciclo', 13), col('Fecha de inscripción', 20), col('Estado inscripción', 19), col('Meses de referencia', 48), moneyCol('Cuota mensual'), ...financialColumns, col('ID alumno', 40, 'text'), col('ID inscripción', 40, 'text')];
  const enrollmentRow = (e: Enrollment): Cell[] => [...identity(students.get(e.studentId)), courseName(e.courseId), e.year, e.date, e.active ? 'Activa' : 'Inactiva', monthsLabel(e.referenceMonths), e.monthlyAmount, ...parts(byEnrollment.get(e.id) ?? []), e.studentId, e.id];
  addTable(book, 'Inscripciones', 'Inscripciones · alumno y curso', snapshot + ' Una fila por inscripción, incluyendo las inactivas.', enrollmentCols, sortedEnrollments.map(enrollmentRow));

  const detailCols = [...identityCols, col('Curso', 48), col('Ciclo', 13), col('Concepto', 25), col('Descripción', 30), col('Período', 14, 'text'), moneyCol('Importe previsto'), moneyCol('Importe pagado'), moneyCol('Saldo pendiente'), col('Estado de pago', 18), col('Última actualización', 26), col('Observación', 42), col('ID inscripción', 40, 'text'), col('ID registro', 40, 'text')];
  const sortedCharges = db.charges.slice().sort((a,b) => {
    const ea = enrollments.get(a.enrollmentId), eb = enrollments.get(b.enrollmentId);
    return compare(ea ? courseName(ea.courseId) : 'Sin inscripción', eb ? courseName(eb.courseId) : 'Sin inscripción') ||
      compare(name(students.get(ea?.studentId ?? '')), name(students.get(eb?.studentId ?? ''))) ||
      (ea?.year ?? 0)-(eb?.year ?? 0) || compare(a.period,b.period) || compare(a.kind ?? '', b.kind ?? '');
  });
  const detailRow = (c: Charge): Cell[] => {
    const e = enrollments.get(c.enrollmentId);
    const b = sum([c]);
    const state = b.total > 0 && b.paid >= b.total ? 'Pagada' : b.paid > 0 ? 'Pago parcial' : 'Impaga';
    const notes = [!e ? 'Sin inscripción asociada' : !students.has(e.studentId) ? 'Sin ficha de alumno' : '', e && !courses.has(e.courseId) ? 'Sin ficha de curso' : '', isSummerMonthlyCharge(c) ? 'Registro histórico de enero/febrero' : ''].filter(Boolean).join(' · ');
    return [...identity(students.get(e?.studentId ?? '')), e ? courseName(e.courseId) : 'Sin inscripción', e?.year ?? '', c.kind === 'registration' ? 'Inscripción' : 'Cooperadora', c.label, c.period, b.total, b.paid, b.pending, state, c.updatedAt ?? '', notes, c.enrollmentId, c.id];
  };
  const detailNote = 'Una fila por concepto registrado. Importe pagado acumulado; no es un historial de movimientos. Última actualización no equivale necesariamente a fecha de pago.';
  addTable(book, 'Pagos y cuotas', 'Pagos · detalle de todos los conceptos', detailNote, detailCols, sortedCharges.map(detailRow));
  addTable(book, 'Pendientes', 'Saldos pendientes · detalle por concepto', 'Incluye todos los saldos positivos, también los de meses futuros. ' + detailNote, detailCols, sortedCharges.filter(c => sum([c]).pending > 0).map(detailRow));

  for (const id of allCourseIds) {
    const course: Course | undefined = courses.get(id);
    const list = sortedEnrollments.filter(e => e.courseId === id);
    addTable(book, courseTabs.get(id)!, courseName(id), (course ? 'Docente: ' + (course.teacher || 'A definir') + ' · ' + course.period + ' · ' : '') + 'Una fila por inscripción. Para el detalle mensual, filtrá Pagos y cuotas por este curso.',
      enrollmentCols, list.map(enrollmentRow));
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
