# CECLA Gestión

Sistema privado para administrar las 18 capacitaciones del Centro de Capacitación Laboral N.º 111, cargar alumnos, vincularlos con cursos y llevar el seguimiento manual de los pagos por mes.

## Tecnologías

- React + TypeScript + Vite.
- Firebase Authentication (correo y contraseña).
- Cloud Firestore.
- Recharts para los balances y gráficos.
- Lucide React para iconografía.

## 1. Instalar y ejecutar

Requiere Node.js 20 o 22.

```cmd
npm install
npm run dev
```

Para comprobar la compilación de producción:

```cmd
npm run build
npm run preview
```

## 2. Firebase ya está configurado

La configuración web del proyecto `gestioncecla-5c5af` ya se encuentra incorporada en `src/lib/firebase.ts`.

Para habilitar el acceso inicial:

1. En [Firebase Console](https://console.firebase.google.com/), abrí el proyecto `gestioncecla-5c5af`.
2. En **Authentication → Sign-in method**, habilitá **Correo electrónico/Contraseña**.
3. En **Authentication → Users**, verificá que exista `admin@cecla.com` y que su UID sea exactamente `JQqxATARXQX5sQE3gf8wc1VD9pw1`. Si todavía no existe, creá la cuenta con la contraseña institucional y comprobá el UID que Firebase le asigne. No guardes la contraseña en el código ni en el repositorio.
4. En **Firestore Database**, creá la base de datos en modo producción si todavía no existe.
5. Desde la carpeta del proyecto, iniciá sesión en Firebase CLI y publicá las reglas incluidas:

```cmd
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules
```

El archivo `.firebaserc` ya apunta al proyecto `gestioncecla-5c5af`.

**Perfil de administrador:** si la cuenta autenticada coincide con el correo y UID institucionales indicados, la aplicación crea automáticamente `users/{UID}` con `role: "admin"` durante el primer inicio de sesión. Las reglas permiten únicamente ese alta inicial y no permiten modificar ni borrar el rol desde el navegador. Si el UID real de Authentication no coincide, no se concederá acceso: verificá el UID en Firebase Console.

**No hace falta crear a mano las colecciones de cursos, alumnos, inscripciones ni pagos.** Cuando Arnaldo inicie sesión por primera vez, el sistema detectará los cursos faltantes y cargará automáticamente los 18 cursos iniciales en Firestore. La carga es idempotente: no reemplaza los cursos que ya existan ni vuelve a insertar los mismos identificadores.

## 3. Catálogo inicial de cursos

Se incorporan automáticamente las 18 capacitaciones vigentes:

1. Tornero.
2. Soldador Básico.
3. Operador Soldador de Proceso MIG-MAG.
4. Aplicación de Pintura en Máquinas Agrícolas.
5. Albañil.
6. Gasista de Unidades Unifuncionales.
7. Auxiliar en Instalación y Mantenimiento de Aire Acondicionado.
8. Electricista en Inmuebles.
9. Elaboración Artesanal de Dulces y Conservas.
10. Cocinero.
11. Informática Orientada a Tareas Administrativas.
12. Secretario Administrativo.
13. Liquidación de Sueldos e Impuestos.
14. Diseño Asistido por Computadora.
15. Auxiliar de Peluquería.
16. Maquillaje Facial.
17. Modista.
18. Mozo Camarero de Salón.

Los datos de alumnos comienzan vacíos: Arnaldo carga cada ficha manualmente. Los cursos se pueden agregar, editar, archivar, reactivar o eliminar desde el sistema.

## 4. Cómo se organizan los datos en Firestore

| Colección | Contenido |
|---|---|
| `users` | Perfil y rol de acceso del administrador. |
| `courses` | Nombre, área, docente, ciclo, horas, período, cuota mensual sugerida y meses de referencia. |
| `students` | Nombre, apellido, DNI y teléfono. |
| `enrollments` | Relación alumno-curso, ciclo, meses elegidos e importe mensual acordado. |
| `charges` | Un registro por alumno y mes, con importe total e importe abonado. |

Cada documento tiene un ID estable. El sistema guarda los cambios en Firestore y permite descargar un respaldo JSON desde Configuración.

## 5. Meses de referencia y pagos

Cada curso tiene su propio período (anual, cuatrimestral u otro) y Arnaldo elige qué meses se controlan. Esa selección se configura al crear o editar el curso. Al inscribir un alumno, los meses se copian como selección inicial, pero pueden ajustarse para ese alumno.

Se crea un registro mensual por cada mes seleccionado. Todos comienzan como **Impaga**. Desde Estado de cuotas, Arnaldo actualiza manualmente cada registro:

- **Impaga:** no se registró ningún pago.
- **Pago parcial:** se ingresa el importe que abonó el alumno.
- **Pagada:** se marca que abonó el importe total del mes.

El sistema no ofrece botones para cobrar, no procesa tarjetas ni inicia transferencias. Solo registra lo que la administración informa.

## 6. Seguridad

Las reglas de `firestore.rules` restringen la lectura y escritura de cursos, alumnos, inscripciones y cuotas a usuarios autenticados cuyo documento `users/{UID}` tenga `role: "admin"`. El rol no puede asignarse desde la aplicación.

No publiques Firestore con reglas abiertas. Antes de cargar datos reales, verificá que Arnaldo pueda iniciar sesión y que la app muestre los 18 cursos.

## 7. Identidad visual

El logo institucional se encuentra en `public/cecla-logo.webp` y se utiliza en el acceso, la navegación y el favicon de la pestaña.


## 8. Instalar como aplicación

CECLA Gestión incluye configuración PWA: manifiesto, iconos de instalación y service worker.

- En Chrome o Edge de escritorio/Android, abrí el sistema y usá **Instalar CECLA Gestión**. Si el navegador no muestra el diálogo automáticamente, abrí su menú y elegí **Instalar aplicación**.
- En iPhone/iPad, abrí la web en Safari, tocá **Compartir** y elegí **Agregar a pantalla de inicio**.
- La instalación requiere publicar el sitio bajo HTTPS (Vercel lo proporciona automáticamente).

La aplicación puede abrirse en una ventana independiente y conserva la estructura necesaria para ofrecer una pantalla de inicio básica sin conexión. Para operar con Firebase, se necesita conexión a Internet.


## Login en una sola pantalla

La pantalla de inicio de sesión ocupa el alto visible completo del dispositivo, sin scroll vertical ni horizontal. El resto de las secciones mantiene su desplazamiento habitual.


## Refinamiento visual

Se unificaron tamaños de botones y controles, se suavizaron bordes y sombras, se ajustaron paneles, tablas, navegación, formularios y el acceso de instalación PWA para una interfaz más limpia y compacta. Se conserva el login a pantalla completa.


## Rediseño del panel principal

Se reorganizó el dashboard en cuatro indicadores compactos, un resumen financiero con barra de progreso (sin gráficos), listado dinámico de cursos activos y accesos directos. El contenido se obtiene de los datos existentes; no se agregan registros de ejemplo.

## Alta integrada e inscripción única

Las instrucciones vigentes se encuentran en ACTUALIZAR.txt. El alta de un alumno incluye el curso, meses de referencia, cuota mensual e inscripción de pago único por curso y ciclo. Los pagos se almacenan en `charges` con `kind` igual a `monthly` o `registration`. Los documentos históricos sin ese campo se interpretan como cuotas. Las inscripciones existentes no reciben cargos nuevos sin una acción explícita del administrador. Los balances incluyen ambos conceptos y los desglosan. Las reglas de Firestore existentes son compatibles. Se preserva el loader, la PWA y los gráficos.

### Cooperadora

Las cuotas mensuales se generan únicamente de marzo a diciembre. Se puede inscribir a un alumno sin seleccionar meses y registrar solo la inscripción única (importe sugerido $10.000). Los registros anteriores se corrigen explícitamente desde Configuración, con respaldo previo y confirmación. Se conservan todas las inscripciones y los pagos previos, incluso parciales. Ver ACTUALIZAR.txt.
