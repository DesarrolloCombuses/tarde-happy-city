# Tarde de juegos y diversión en Happy City – Combuses

Programa de Bienestar Familiar. Formulario web para inscribir a los hijos e hijas de los colaboradores de Combuses a la tarde de juegos y diversión en **Happy City (centro comercial Viva Envigado)**, el **viernes 18 de diciembre de 2026, de 2:00 a 5:00 p. m.** El evento es exclusivo para hijos de colaboradores: al inscribirlos, el colaborador declara que son sus hijos.

El colaborador escribe su cédula, la página trae su nombre y cargo de la tabla `employees` (solo empleados activos: conductores, administrativos, todos), y el colaborador inscribe a todos sus hijos en una sola inscripción con **nombre completo y edad** de cada uno. El equipo consulta, descarga en CSV y elimina inscripciones desde un panel con usuario y contraseña, y el día del evento lo usa como checklist para marcar quién ingresó.

Es la misma app de los obsequios de Halloween, reciclada: mismo diseño de pasos, panel, tiempo real y app instalable, con tema de Navidad y **tablas nuevas** en Supabase. Las tablas de Halloween (`acudientes` y `ninos`) no se tocan: su información sigue guardada como estaba.

- `index.html`: formulario público. El botón "Regístrate" del encabezado lleva al paso de la cédula. Va en tres pasos: 1) cédula y celular (se verifica que sea colaborador activo), 2) todos los hijos, 3) confirmar que están todos.
- `admin.html`: panel del equipo y checklist del ingreso al evento. Solo entran las personas registradas como administradoras.

HTML, CSS y JavaScript sin frameworks ni paso de compilación. La librería de Supabase se carga desde jsDelivr.

## Configurar Supabase (una sola vez)

1. **Crear las tablas.** En Supabase > SQL Editor > New query, pega todo el contenido de `supabase/migrations/20261213120000_tarde_happy_city.sql` y ejecútalo (Run). Se puede volver a ejecutar sin perder datos. Al final muestra una fila de comprobación: `empleados_activos_visibles` debe ser mayor que 0 (si sale 0, las funciones no están viendo la tabla `employees`) y `personas_del_panel` dice cuántas personas pueden entrar al panel.

   Crea `happy_city_colaboradores` y `happy_city_hijos`, con sus funciones. No modifica `employees` ni las tablas de Halloween.

   **Con este paso el formulario ya funciona para todo el personal**, sin usuario ni contraseña: cada colaborador solo escribe su cédula.
2. **Equipo del panel.** Se comparte con Halloween: quien ya entraba al panel de Halloween entra también a este, con el mismo correo y contraseña. Para agregar a alguien más:
   - Authentication > Users > Add user > Create new user: correo, contraseña y "Auto Confirm User". Puede ser una cuenta por persona o una sola para todo el equipo del evento, que se puede abrir en varios celulares a la vez.
   - En el SQL Editor, cambiando el correo:

     ```sql
     insert into public.administradores (user_id, email)
     select id, email from auth.users where email = 'persona@combuses.com'
     on conflict (user_id) do nothing;
     ```

   Para quitarle el acceso: `delete from public.administradores where email = 'persona@combuses.com';` (lo quita de los dos paneles).

**Aforo:** máximo 120 personas inscritas entre colaboradores e hijos (cada uno cuenta 1). Lo controla el servidor (`happy_city_cupos_libres()` en el SQL, revisada al buscar la cédula y otra vez al guardar, con un candado para inscripciones simultáneas). Cuando no alcanzan los cupos, el formulario dice que el aforo ya se llenó. Si se elimina una inscripción en el panel, sus cupos quedan libres. Para cambiarlo: `AFORO` en `js/config.js` y el 120 de `happy_city_cupos_libres()`.

**Apagar el formulario:** se cierra solo al terminar el plazo. Para cerrarlo antes (por ejemplo, si se llenó el cupo), ejecuta `supabase/desactivar-formulario.sql`; para encenderlo otra vez, `supabase/activar-formulario.sql`. Los datos guardados no se borran.

La URL del proyecto y la clave pública (`sb_publishable_…`) están en `js/config.js`. **Nunca pongas ahí la clave secreta** (`service_role` o `sb_secret_…`).

### Cómo se protegen los datos

- El público (rol `anon`) no tiene permiso para leer, modificar ni borrar las tablas. Solo puede llamar a dos funciones:
  - `happy_city_buscar_colaborador(cedula)`: devuelve **solo nombre y cargo** de un empleado **activo**. Nunca salario, teléfono ni ningún otro dato de `employees`.
  - `happy_city_inscribir(...)`: vuelve a validar en el servidor el plazo, que la cédula sea de un empleado activo, la declaración de que son sus hijos, la autorización de datos, la edad (0 a 15 años), que no se repita un hijo en la misma inscripción y que el colaborador no se haya inscrito antes, y guarda al colaborador con sus hijos juntos o no guarda nada. El nombre y el cargo se toman de `employees`, no de lo que envíe el navegador.
- Las dos funciones admiten máximo 40 consultas por conexión cada 10 minutos (tabla `consultas_publicas`), para que nadie pueda sacar la lista de empleados probando cédulas. Solo responden dentro del plazo de inscripción.
- La tabla `employees` no se modifica: las inscripciones guardan `empleado_id` sin llave foránea, para no afectar a las otras aplicaciones que la usan.
- Con la seguridad por filas (RLS) de Supabase, solo quien está en `administradores` puede ver y eliminar. Al eliminar un colaborador se eliminan sus hijos.
- Cada cédula se inscribe una sola vez, con todos sus hijos. No se piden documentos de los niños, así que si papá y mamá trabajan en Combuses y los dos inscriben al mismo niño, el sistema no lo detecta: revisa los nombres repetidos en el CSV.

## Cómo abrirla

La aplicación usa módulos de JavaScript (`import`/`export`), y el navegador no los carga si se abre `index.html` con doble clic. Hay que servirla desde un servidor. Dentro de esta carpeta ejecuta:

```
python servidor-local.py
```

y abre <http://127.0.0.1:8092/> (formulario) o <http://127.0.0.1:8092/admin.html> (panel). En la consola aparece también la dirección para abrirla desde el celular en la misma red Wi-Fi.

- Sirve todo sin caché: cada cambio en el código se ve con solo recargar la página.
- Usa el puerto 8092 y no el 8090 de la app de Halloween: así las dos apps no comparten caché ni service worker.
- No uses `python -m http.server`: en Windows rechaza conexiones cuando el navegador pide todos los módulos a la vez.

## Probar sin Supabase (modo de prueba)

Para probar todo antes de correr el SQL, dentro de esta carpeta ejecuta:

```
python demo/servidor-demo.py
```

y abre <http://127.0.0.1:8093/> (formulario) y <http://127.0.0.1:8093/admin.html> (panel).

- Es la app real; solo cambia la conexión: en vez de Supabase, el servidor de prueba responde lo mismo que las funciones del SQL (colaborador activo, edades, duplicados, plazo) con colaboradores ficticios.
- Arriba aparece un aviso "Prueba" con las cédulas de prueba; al tocar una se escribe en el formulario. Hay tres colaboradores activos (uno sin cargo) y uno retirado, que debe ser rechazado.
- Panel: `admin@combuses.test`, contraseña `navidad` (el aviso tiene un botón que los llena).
- Los datos viven en la memoria del servidor de prueba: se borran al cerrarlo (Ctrl+C). Nunca toca Supabase.

## Publicación (GitHub Pages)

La app está publicada con GitHub Pages desde la rama `main` del repositorio `DesarrolloCombuses/tarde-happy-city`:

- Formulario para los colaboradores: <https://desarrollocombuses.github.io/tarde-happy-city/>
- Panel del equipo: <https://desarrollocombuses.github.io/tarde-happy-city/admin.html>

Para publicar un cambio: cambia `VERSION` en `sw.js`, haz commit y `git push`. GitHub Pages lo publica en uno o dos minutos y las apps abiertas o instaladas se actualizan solas.

`_config.yml` deja fuera del sitio publicado lo que no es de la app (`demo/`, `supabase/`, `servidor-local.py` y este README); siguen en el repositorio.

## App instalable (PWA) y versiones

- Se puede instalar en el celular o el computador como una app. En Android, Chrome o Edge aparece el botón "Instalar app" en el pie de página. En iPhone: Compartir > Agregar a inicio. El formulario y el panel se instalan como apps distintas.
- La versión se ve en el pie de página (por ejemplo `v1.0.0`). Al tocarla se busca una actualización en ese momento.
- La caché de esta app usa el prefijo `tarde-happy-city-`, distinto al de Halloween: aunque las dos estén en el mismo dominio de GitHub Pages, no se borran la una a la otra.

## Ingreso al evento (checklist)

El día del evento, el equipo entra a `admin.html` (en el celular o el computador) y usa el listado como checklist en la entrada de Happy City:

- Toca **Asistió** (verde) o **No asistió** (rojo) en cada niño. Tocar otra vez el marcado lo deja pendiente, por si hubo un error.
- **Todos asistieron**, debajo del nombre del colaborador, marca de una vez a todos sus hijos.
- Los contadores de arriba (Inscritos, Pendientes, Asistieron, No asistieron) también filtran el listado.
- El buscador encuentra por cédula o nombre del colaborador, o por nombre del hijo, sin importar tildes ni mayúsculas.
- Cada marca guarda la hora y el correo de quien la hizo, y sale en el CSV.
- Se pueden usar varios celulares a la vez: lo que marca uno aparece en los demás en un par de segundos ("En vivo").

## Dónde cambiar cada cosa

| Quiero cambiar…                              | Archivo |
| -------------------------------------------- | ------- |
| Plazo de inscripción, edad máxima, máximo de hijos | `js/config.js` **y** el SQL de `supabase/migrations/` (función `happy_city_inscripciones_abiertas`, `c_edad_max` y `c_max_hijos` de `happy_city_inscribir`, y la restricción `happy_city_hijos_edad_check`); luego vuelve a ejecutar el SQL |
| Fecha, hora o lugar del evento               | `index.html` (encabezado y mensaje final) |
| Mensajes de error y reglas de validación     | `js/validacion.js` (y las mismas reglas en el SQL) |
| Versión de la app (al publicar cambios)      | `VERSION` en `sw.js` |
| Nombre e íconos de la app instalada          | `manifest.webmanifest`, `manifest-admin.webmanifest` y `assets/iconos/` |
| Colores y tipografías                        | `css/tokens.css` |
| Luces, nieve y estrellas del fondo           | `css/ambiente.css` y `assets/img/guirnalda.svg` |
| Árbol del encabezado y de la pestaña         | `assets/img/arbol.svg` |
| Columnas del CSV                             | `js/servicios/exportacion.js` |

Si cambias la edad máxima, actualiza también los textos "de 0 a 15 años" de `index.html` (las opciones de edad del formulario salen solas de `EDAD_MAX`).

## Estructura

```
index.html                  Formulario público y plantilla de la tarjeta de cada hijo
admin.html                  Panel del equipo: inicio de sesión y checklist del ingreso
sw.js                       Service worker: VERSION de la app, caché y actualización automática
manifest*.webmanifest       Datos de las apps instalables (formulario y panel)
servidor-local.py           Servidor de desarrollo sin caché, puerto 8092 (no se publica)
demo/                       Modo de prueba sin Supabase, puerto 8093 (no se publica)
supabase/migrations/        Tablas, permisos y funciones (SQL)
assets/iconos/              Íconos de la app (Android, iPhone y adaptable)
assets/img/                 Árbol de Navidad, guirnalda de luces y logos de Combuses
css/                        tokens (tema), base, ambiente (fondo), hero, formulario, listado, admin
js/
  main.js, admin.js         Puntos de entrada del formulario y del panel
  pwa.js                    Service worker, versión, actualización e "Instalar app"
  config.js                 Plazo, edades, límites y conexión a Supabase
  validacion.js             Reglas y mensajes de error
  servicios/                Supabase, inscripciones, sesión y CSV
  componentes/              Pasos del formulario, colaborador, hijos, plazo, acceso y listado
```

## Datos

Tablas nuevas en Supabase:

- `happy_city_colaboradores`: el colaborador que inscribe. `empleado_id`, nombre y cargo (tomados de `employees`), cédula (única), celular, declaración de que son sus hijos, autorización de datos y fecha de inscripción.
- `happy_city_hijos`: colaborador, orden en el formulario, nombres y apellidos, edad (0 a 15 años) y asistencia al evento (`asistio`, `no_asistio` o vacía = pendiente, con la hora y el correo de quien la marcó).

Compartidas con Halloween: `administradores` (equipo del panel) y `consultas_publicas` (límite de consultas, se limpia sola).

Tablas de Halloween que siguen guardadas sin cambios: `acudientes` y `ninos`. Se pueden consultar en Supabase > Table Editor o descargar en CSV desde el panel de Halloween.
