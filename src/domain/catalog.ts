import type { Course } from './model';

/**
 * Catálogo inicial de las 18 capacitaciones vigentes de CECLA N.º 111.
 * Se crea automáticamente en Firestore al ingresar por primera vez.
 * Los meses de referencia quedan vacíos para que Arnaldo los configure
 * según el período real de cada curso antes de inscribir alumnos.
 */
export const INITIAL_COURSES: Course[] = [
  { id: 'tornero', name: 'Tornero', area: 'Metalmecánica e industria', teacher: 'Montes Miguel Ángel', year: 2027, hours: 450, period: 'Anual', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'soldador-basico', name: 'Soldador Básico', area: 'Metalmecánica e industria', teacher: 'Pineda Mario Enfemio', year: 2027, hours: 300, period: 'Anual', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'operador-soldador-mig-mag', name: 'Operador Soldador de Proceso MIG-MAG', area: 'Metalmecánica e industria', teacher: 'González Wilhjelm Arnaldo Javier', year: 2027, hours: 150, period: 'Ambos cuatrimestres', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'aplicacion-pintura-maquinas-agricolas', name: 'Aplicación de Pintura en Máquinas Agrícolas', area: 'Metalmecánica e industria', teacher: 'A confirmar', year: 2027, hours: 140, period: 'Cuatrimestral', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'albanil', name: 'Albañil', area: 'Construcción e instalaciones', teacher: 'Sacchi Ezequiel', year: 2027, hours: 420, period: '1.º cuatrimestre', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'gasista-unidades-unifuncionales', name: 'Gasista de Unidades Unifuncionales', area: 'Construcción e instalaciones', teacher: 'Iturra Rubén', year: 2027, hours: 606, period: 'Anual', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'auxiliar-aire-acondicionado', name: 'Auxiliar en Instalación y Mantenimiento de Aire Acondicionado', area: 'Construcción e instalaciones', teacher: 'Delgado Joel Eliseo', year: 2027, hours: 400, period: 'Anual', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'electricista-inmuebles', name: 'Electricista en Inmuebles', area: 'Construcción e instalaciones', teacher: 'Reinozo Daniel Adrián', year: 2027, hours: 850, period: 'Anual', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'dulces-conservas', name: 'Elaboración Artesanal de Dulces y Conservas', area: 'Gastronomía', teacher: 'Santos Verónica Graciela', year: 2027, hours: 180, period: '1.º cuatrimestre', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'cocinero', name: 'Cocinero', area: 'Gastronomía', teacher: 'Verónica Santos', year: 2027, hours: 600, period: 'Anual', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'informatica-administrativa', name: 'Informática Orientada a Tareas Administrativas', area: 'Informática y administración', teacher: 'Perassi Fabricio', year: 2027, hours: 120, period: '1.º cuatrimestre', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'secretario-administrativo', name: 'Secretario Administrativo', area: 'Informática y administración', teacher: 'Sacco Yanina', year: 2027, hours: 200, period: 'Anual', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'liquidacion-sueldos-impuestos', name: 'Liquidación de Sueldos e Impuestos', area: 'Informática y administración', teacher: 'Arrieta Verónica Soledad', year: 2027, hours: 120, period: '1.º cuatrimestre', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'diseno-asistido-computadora', name: 'Diseño Asistido por Computadora', area: 'Informática y administración', teacher: 'A confirmar', year: 2027, hours: 144, period: '1.º cuatrimestre', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'auxiliar-peluqueria', name: 'Auxiliar de Peluquería', area: 'Diseño, estética y oficios creativos', teacher: 'Falzetti Jaquelina', year: 2027, hours: 400, period: 'Anual', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'maquillaje-facial', name: 'Maquillaje Facial', area: 'Diseño, estética y oficios creativos', teacher: 'Iñiguez Karina Trinidad', year: 2027, hours: 220, period: '1.º cuatrimestre', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'modista', name: 'Modista', area: 'Diseño, estética y oficios creativos', teacher: 'Dure Sandra', year: 2027, hours: 220, period: 'Cuatrimestral', monthlyAmount: 0, referenceMonths: [], active: true },
  { id: 'mozo-camarero-salon', name: 'Mozo Camarero de Salón', area: 'Servicios', teacher: 'Beltramone Mario Ángel', year: 2027, hours: 220, period: 'Cuatrimestral', monthlyAmount: 0, referenceMonths: [], active: true },
];
