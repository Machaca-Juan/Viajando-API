# Viajando API

Backend común para la app Android del proyecto Viajando. Express + MySQL 8.0.16 o superior. Los tres integrantes usan una misma URL HTTPS, una base de datos y un identificador de lugar compartido. Requiere Node.js 22 o 24 y npm.

## 1. Arranque local en Windows

Descomprime el proyecto en una carpeta independiente, por ejemplo `C:\UNAP\PROYECTOS\Viajando-API`. Abre PowerShell en la carpeta donde está package.json.

```powershell
npm.cmd ci
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copia la cadena que imprime el último comando a JWT_SECRET en .env. Usa una clave diferente en la nube. Completa DATABASE_URL con una base **nueva** llamada viajando, independiente de MiBolsillo.

**Si ya tienes MySQL local**, abre MySQL Workbench con tu cuenta de administración y ejecuta una sola vez, sustituyendo la contraseña del ejemplo:

```sql
CREATE DATABASE viajando CHARACTER SET utf8mb4;
CREATE USER 'viajando'@'localhost' IDENTIFIED BY 'TU_CLAVE_LOCAL_LARGA';
GRANT ALL PRIVILEGES ON viajando.* TO 'viajando'@'localhost';
```

En .env configura `DATABASE_URL=mysql://viajando:TU_CLAVE_LOCAL_LARGA@127.0.0.1:3306/viajando`. Si tu contraseña contiene signos reservados de URL, codifica ese componente (por ejemplo, @ como %40).

**Si prefieres Docker**, el archivo compose.yaml inicia únicamente MySQL. En .env agrega MYSQL_LOCAL_PASSWORD y MYSQL_LOCAL_ROOT_PASSWORD con dos valores diferentes. Ejecuta `docker compose up -d`, espera el arranque y configura DATABASE_URL con el usuario viajando, la primera contraseña y el puerto **3307**.

Después:

```powershell
npm.cmd run migrate
npm.cmd run seed
npm.cmd start
```

Abre [disponibilidad](http://localhost:3000/api/v1/ready) y [Swagger interactivo](http://localhost:3000/docs/). Ready debe devolver `{"estado":"listo"}`. El seed agrega cuatro categorías y tres atractivos ficticios de Puno; las coordenadas y precios son datos de demostración. Puedes volver a ejecutar el seed sin duplicar las fichas iniciales intactas.

## 2. Primera cuenta administrativa

En .env configura ADMIN_EMAIL y ADMIN_PASSWORD (10–128 caracteres). En una terminal privada ejecuta `npm.cmd run admin`. Guarda el código de recuperación que aparece una sola vez y retira ambas variables de .env. El comando crea una cuenta nueva y rechaza un correo ya existente. Evita ejecutarlo durante cada despliegue. No se incluyen contraseñas predeterminadas.

En Swagger ejecuta POST /auth/login y copia el campo token. Pulsa **Authorize**, pega solo el token y ejecuta GET /me. Una cuenta normal nace con el rol USUARIO. Para probar los tres roles, crea dos usuarios de prueba desde /auth/registro, deja uno como usuario y aprueba la solicitud del otro como indica el flujo de abajo.

## 3. Una URL para todo el equipo en Railway

1. Sube el contenido de esta carpeta a la raíz de un repositorio privado nuevo, por ejemplo Viajando-API. Incluye package-lock.json, migrations y railway.json. Excluye .env y node_modules mediante el .gitignore incluido.
2. En Railway crea un proyecto, añade MySQL con almacenamiento persistente y un servicio desde el repositorio GitHub. Si guardaste la API en una subcarpeta, configura esa carpeta como Root Directory.
3. En las variables **del servicio de la API**, asigna DATABASE_URL a la referencia privada MYSQL_URL del servicio MySQL. Si el servicio se llama MySQL, la expresión habitual es `${{MySQL.MYSQL_URL}}`. Añade un JWT_SECRET aleatorio estable. Railway asigna PORT.
4. Despliega. railway.json configura **npm run migrate** antes del despliegue, **npm start** para el proceso web y **/api/v1/ready** como comprobación. Mantén una instancia web en esta primera versión. Comprueba el plan y el coste de los dos servicios en tu cuenta.
5. Genera el dominio público en la configuración de red **de la API**. Abre https://TU-DOMINIO/api/v1/ready y https://TU-DOMINIO/docs/ desde otro teléfono. La base MySQL utiliza la red privada del proyecto.
6. Para preparar el catálogo inicial, ejecuta `npm run seed` una vez en una terminal del servicio con acceso a esa red. Para crear el primer administrador usa `npm run admin` de la misma forma, con ADMIN_EMAIL y ADMIN_PASSWORD temporales. Mantén privado el código de recuperación. La cuenta de Railway debe permitirte ejecutar comandos en el contenedor (por ejemplo Railway SSH). Una terminal en tu PC requiere una conexión de red distinta para alcanzar MySQL privado.
7. Comparte con tus compañeros la URL base terminada en **/api/v1/** y la URL de Swagger. Registra una cuenta de prueba desde un dispositivo e inicia sesión en otro para verificar la base compartida.

Documentación del proveedor: [Express](https://railway.com/guides/express), [MySQL y variables](https://docs.railway.com/databases/mysql), [comandos previos al despliegue](https://docs.railway.com/deployments/pre-deploy-command).

### Recorridos en el mapa

Despliega la API y agrega `GOOGLE_ROUTES_API_KEY` a las variables del servicio en Railway. Usa una clave de servidor restringida a [Routes API](https://developers.google.com/maps/documentation/routes/get-api-key). La clave de Maps SDK de Android sigue configurada por separado. Este cambio no requiere una migración de MySQL.

`POST /api/v1/itinerarios/recorrido` requiere sesión y admite hasta diez tramos por petición. Solo consulta a Google cuando el viajero pide el trazado. `GOOGLE_ROUTES_MAX_DIA` limita las consultas por proceso (100 por defecto). Configura el cupo también en Google Cloud si necesitas que se mantenga entre reinicios o réplicas.

## 4. Contrato para Android

- Producción: `https://TU-DOMINIO/api/v1/`. Desarrollo con emulador: `http://10.0.2.2:3000/api/v1/`. Android necesita permiso INTERNET; el HTTP local puede necesitar una excepción exclusiva de debug. Usa HTTPS en la nube.
- JSON en UTF-8. Envía `Authorization: Bearer TOKEN` a las rutas autenticadas. El cliente guarda la credencial en almacenamiento privado protegido por Android Keystore. En un arranque usa GET /me para obtener identidad y rol. En un 401 limpia la sesión. Logout revoca la sesión actual en el servidor.
- El código de recuperación es privado. Muéstralo una vez al registrarse para que el usuario lo conserve. La recuperación requiere correo más código, cambia la contraseña, cierra todas las sesiones y entrega un nuevo código.
- Los ID locales de Room pertenecen a cada instalación. Usa los ID remotos al sincronizar. Empieza con cuentas de demostración creadas en la API. Room puede seguir como caché local después de integrar los repositorios.
- Un precio se guarda en **céntimos de sol**. `850` equivale a S/ 8,50, `0` es gratis y `null` indica un precio desconocido. La ficha con precio también incluye su unidad.
- Consulta `GET /api/v1/categorias?grupo=OFERTAS&subtipo=BIEN` para productos y cambia el subtipo a `SERVICIO` para servicios. Los productos admiten precio por unidad, paquete o kilo y modalidad de entrega. Los servicios admiten sus propias unidades de cobro y modalidad de reserva.
- Una ficha admite una foto principal. Envía `fotoUrl` con un enlace HTTPS o `fotoAdjunta` en Base64 sin prefijo (JPEG, PNG o WebP de hasta 450 000 bytes). Para retirar una foto subida anteriormente, envía `quitarFotoAdjunta: true`. Cuando se publica la ficha, el campo `fotoRuta` indica dónde obtener la imagen guardada.
- Los listados paginados usan limite (1–100; predeterminado 30) y offset (desde 0). El JSON es una lista. Si trae menos elementos que el límite, alcanzaste el final. Busca los filtros de cada ruta en Swagger.
- JSON de error: `{"error":"mensaje"}`. 400 indica datos inválidos; 401 sesión ausente o caducada; 403 rol insuficiente; 404 recurso ausente o ajeno; 409 conflicto; 429 demasiados intentos. Un PUT reemplaza el recurso editable completo. En PATCH se envían los campos indicados en el contrato.
- Se incluye **openapi.json** para importar en Postman, Bruno o un generador de cliente. La misma especificación se sirve en /openapi.json y en /docs/. Para ver ejemplos de creación, aprobación y planificación abre **EJEMPLOS.md**.

## 5. Reparto por integrante

| Integrante | Funciones que puede conectar |
|---|---|
| Explorar | Listar categorías y lugares publicados; buscar por nombre, tipo, categoría o zona; aplicar un rectángulo de mapa; abrir una ficha con foto, coordenadas, precio, horario, contacto, puntuación y reseñas. La ubicación del teléfono y el dibujo del mapa se hacen en Android. |
| Viaje | Guardar y quitar favoritos; recomendar lugares por categorías favoritas; reseñar un lugar; crear, leer, editar, reordenar y eliminar itinerarios propios. Recibir propuestas automáticas para el presupuesto y los días. |
| Cuentas y gestión | Registro, sesión, recuperación, perfil, solicitud de rol y revisión; crear y editar negocios propios, publicación del catálogo, gestión de usuarios y categorías, moderación y auditoría. |

Un negocio y un atractivo son dos tipos de **Lugar**. La ficha del responsable y la ficha pública comparten id. Al crear o editar un negocio, su estado pasa a PENDIENTE. Una nueva edición retira temporalmente la ficha pública hasta la siguiente aprobación. Los itinerarios guardados conservan una copia del nombre, las coordenadas y el coste que tenían las paradas al guardar. Al editar el itinerario se recalculan las paradas enviadas según el catálogo publicado vigente.

## 6. Pruebas

`npm test` ejecuta pruebas unitarias del planificador. Para probar la integración crea otra base vacía, por ejemplo **viajando_test**, con permisos para el usuario de pruebas. En una terminal separada configura DATABASE_URL apuntando a esa base y un JWT_SECRET de pruebas. Ejecuta **npm run test:integration**. La prueba migra la base y crea registros identificados con un sufijo único. Conserva sus datos para inspección. Se exige un nombre de base terminado en _test.

Las pruebas ejercitan el registro, las sesiones, la aprobación del responsable, el rechazo al editar un negocio ajeno, las fichas públicas, la moderación, el guardado transaccional y los permisos de los planes. El proyecto entrega el backend; Android se conecta desde sus repositorios con Retrofit.


## Ubicación de fichas y búsqueda avanzada

- `GET /api/v1/ubicaciones/provincias` devuelve las 13 provincias de Puno y sus 110 distritos. Los códigos y nombres provienen del [listado UBIGEO del INEI](https://www.datosabiertos.gob.pe/dataset/datos-de-registros-de-nacidos-vivos/resource/573f433b-0d44-46e2-932e-14abb9757860).
- Envía `distritoUbigeo` al crear o actualizar una ficha. La API obtiene la provincia desde el distrito y conserva latitud y longitud como coordenadas independientes. `zona` permite añadir un sector o referencia. Si se omite y hay un distrito, la API usa el nombre de este. Las fichas antiguas conservan sus datos.
- En `GET /api/v1/lugares` se pueden combinar `provinciaUbigeo`, `distritoUbigeo`, `subtipo` y `puntuacionMinima`. En ofertas se admite `precioMinCentimos`, `precioMaxCentimos` y `unidadPrecio`. Para fiestas y eventos, `fechaDesde` y `fechaHasta` devuelven fichas cuyo evento se cruza con ese intervalo.


## Guía de atractivos turísticos

El detalle público `GET /api/v1/lugares/{id}` incluye `guia`. Si falta completar la guía, el valor es `null`. El listado del catálogo mantiene su respuesta habitual.

| Dato | Contenido |
| --- | --- |
| `actividades` | Lista ordenada de actividades. Cada una tiene `titulo` y puede incluir `descripcion` y `duracionMinutos`. |
| `recomendaciones` | Lista ordenada de consejos para preparar la visita. |
| `altitudMetros` | Altitud en metros sobre el nivel del mar. |
| `temperaturaMinC`, `temperaturaMaxC`, `referenciaTemperatura` | Rango orientativo en grados Celsius y el contexto del dato, como una temporada o un horario. |
| `mejorEpoca`, `duracionVisitaMinutos` | Época y duración sugeridas para la visita. |
| `comoLlegar`, `accesibilidad`, `reservasOPermisos` | Información de acceso, accesibilidad y requisitos de entrada. |
| `fuenteUrl`, `actualizadoEn` | Enlace HTTPS opcional de referencia y fecha de la última edición en UTC. |

Un administrador puede consultar y actualizar la guía en `GET /api/v1/admin/atractivos/{id}/guia` y `PATCH /api/v1/admin/atractivos/{id}/guia`. El PATCH conserva los campos omitidos. Si se envía una lista, se reemplaza completa y se conserva el orden enviado. Una lista vacía elimina sus elementos y `null` limpia un campo individual.

Ejemplo de PATCH para una ficha de prueba

```json
{
  "actividades": [
    { "titulo": "Recorrer el sendero", "duracionMinutos": 40 },
    { "titulo": "Visitar el mirador" }
  ],
  "recomendaciones": ["Consultar el horario de ingreso antes de salir."],
  "duracionVisitaMinutos": 90
}
```

La migración 007 crea las tablas de guías, actividades y recomendaciones. Los datos se pueden cargar en Swagger a medida que el equipo confirme la información de cada atractivo.


Los formularios de atractivos pueden enviar un objeto opcional `guia` con los mismos datos al crear o editar una propuesta o una ficha de administrador. Si lo envían, la guía se guarda como parte de la ficha y reemplaza los datos anteriores. Si lo omiten, se conserva la guía previa. `guia: {}` retira la guía. La edición de una propuesta usa `GET /api/v1/me/propuestas-lugares/{id}` para volver a cargar los datos guardados. Esta ruta solo está disponible para el autor y los cambios vuelven a revisión antes de publicarse.
