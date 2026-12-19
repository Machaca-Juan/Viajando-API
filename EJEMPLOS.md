# Primer recorrido del equipo

Todas las rutas siguientes son relativas a /api/v1. Inicia cada sesión desde Swagger, cambia el token con Authorize cuando cambies de cuenta y usa los ID devueltos por tu servidor. Los números de estos ejemplos son ilustrativos.

## Cuentas y Mis negocios

**POST /auth/registro** recibe:

```json
{"nombre":"Ana Quispe","correo":"ana@example.com","contrasena":"UnaClaveDePrueba2026"}
```

Conserva el codigoRecuperacion de la respuesta. Inicia sesión mediante **POST /auth/login** con correo y contrasena. El servidor devuelve token, expiresIn (segundos) y usuario. Para modificar el nombre usa **PATCH /me** con `{"nombre":"Ana María Quispe"}`.

Como Ana, **POST /me/solicitudes** con `{"motivo":"Soy responsable de Café del Puerto y quiero registrar mi negocio."}`. Como administrador, abre GET /admin/solicitudes y **PATCH /admin/solicitudes/{id}** con `{"estado":"APROBADA"}`. La decisión y el cambio de rol son atómicos. Vuelve a usar el token de Ana y consulta GET /me para actualizar el rol en Android.

**POST /me/negocios** con el token de Ana. Toma primero un categoriaId real de **GET /categorias?grupo=OFERTAS**:

```json
{
  "nombre": "Café del Puerto",
  "categoriaId": 3,
  "subtipo": "SERVICIO",
  "descripcion": "Cafetería con desayuno y bebidas calientes.",
  "direccion": "Jr. del Puerto 120",
  "zona": "Puno",
  "latitud": -15.832,
  "longitud": -70.021,
  "horario": "Lun–sáb 07:00–19:00",
  "contacto": "reservas@example.com",
  "precioCentimos": 850,
  "unidadPrecio": "CONSUMO"
}
```

El resultado incluye id, responsableId y estado PENDIENTE. Usa `BIEN` para una oferta de productos o `SERVICIO` para una de atención, comida u hospedaje. Las fichas previas y las nuevas sin subtipo se muestran como `SERVICIO`. Agrega fotoUrl si tienes una imagen accesible por HTTPS. El precio y su unidad se pueden omitir juntos. Al editar usa GET /me/negocios/{id} para precargar la app y PUT a la misma ruta con los campos editables completos.

Si seleccionas **Otro**, usa el ID de la categoría con `permitePersonalizada: 1` y envía `categoriaPersonalizada` con lo que ofreces. Por ejemplo, «Guarda de equipaje». La ficha muestra ese texto y conserva el ID de Otro para los filtros del catálogo.

**Publicar:** como administrador, PATCH /admin/lugares/{id}/publicacion con `{"estado":"PUBLICADO"}`. Verifica que un segundo responsable no pueda editar el negocio del primero. La asignación de una ficha nueva proviene de la identidad del token.

**Rechazar:** usa la misma ruta con `{"estado":"RECHAZADO","motivoRechazo":"Actualiza el horario del local."}`. El responsable verá el motivo en GET /me/negocios. Al editar y reenviar la ficha con PUT /me/negocios/{id}, vuelve a estado PENDIENTE y se limpia el motivo anterior. El catálogo público solo devuelve fichas publicadas. En Railway, la migración `002_motivo_rechazo.sql` debe aplicarse antes de usar este flujo.

## Explorar y reseñas

| Vista | Catálogo publicado | Subtipos |
| --- | --- | --- |
| Lugares turísticos | `GET /lugares?grupo=LUGARES` | `ATRACTIVO_TURISTICO`, `FESTIVIDAD` (Fiestas y eventos) |
| Ofertas | `GET /lugares?grupo=OFERTAS` | `SERVICIO`, `BIEN` |

- Combina `grupo` con `subtipo`, `categoriaId`, búsqueda `q` o `zona`. Por ejemplo, `GET /lugares?grupo=LUGARES&subtipo=FESTIVIDAD`.
- `tipo=ATRACTIVO` y `tipo=NEGOCIO` siguen disponibles en el catálogo y las respuestas. Los filtros nuevos sirven para las dos vistas de Explorar.
- GET /lugares?sur=-15.9&norte=-15.7&oeste=-70.2&este=-69.9 entrega los marcadores del área visible. Recorre la paginación para mapas con muchos lugares.
- GET /lugares/{id} devuelve la ficha con latitud, longitud, promedio y totalResenas. GET /lugares/{id}/resenas es público.
- Como usuario autenticado, PUT /me/favoritos/{id} guarda el lugar; DELETE sobre esa ruta lo quita. GET /me/recomendaciones devuelve otros lugares publicados de categorías favoritas.
- PUT /lugares/{id}/mi-resena con `{"puntuacion":5,"comentario":"Buena atención"}` crea o actualiza una única reseña por persona y ficha publicada de cualquiera de los dos grupos. La puntuación admite enteros de 1 a 5. El administrador puede ocultarla con PATCH /admin/resenas/{id} y `{"estado":"OCULTA"}`. Solo las reseñas visibles cuentan en el promedio.

## Proponer un lugar

Una persona con sesión iniciada puede enviar **POST /me/propuestas-lugares**. Usa un `categoriaId` obtenido de **GET /categorias?grupo=LUGARES**.

```json
{
  "nombre": "Festival de danzas de muestra",
  "categoriaId": 2,
  "descripcion": "Presentaciones de danza y música en la plaza.",
  "direccion": "Plaza principal",
  "zona": "Puno",
  "latitud": -15.84,
  "longitud": -70.02,
  "subtipo": "FESTIVIDAD",
  "fechaInicio": "2027-02-02",
  "fechaFin": "2027-02-10",
  "mostrarCredito": true
}
```

- La propuesta queda en `PENDIENTE`. Consulta tus propuestas con **GET /me/propuestas-lugares** y corrige una ficha pendiente o rechazada con **PUT /me/propuestas-lugares/{id}**.
- El administrador revisa **GET /admin/lugares?grupo=LUGARES&estado=PENDIENTE** y decide en **PATCH /admin/lugares/{id}/publicacion**. El nombre público aparece en `propuestoPor` si la persona envió `mostrarCredito: true`. Los lugares oficiales muestran «Equipo Viajando».
- El equipo puede crear fichas con **POST /admin/atractivos** usando los mismos subtipos de lugares. Las fechas son opcionales para **Fiestas y eventos**. Si se indica la fecha final, también se debe indicar la inicial. Las fichas anteriores con subtipo `EVENTO_CULTURAL` aparecen como `FESTIVIDAD`.

## Viaje manual y mapa

**POST /itinerarios** usa lugares publicados. El orden de aparición en la lista determina el orden dentro de cada día:

```json
{
  "nombre": "Dos días en Puno",
  "fechaInicio": "2027-01-10",
  "dias": 2,
  "presupuestoCentimos": 15000,
  "paradas": [{"dia":1,"lugarId":1},{"dia":1,"lugarId":2},{"dia":2,"lugarId":3}]
}
```

La respuesta entrega la agenda guardada, coordenadas, totalConocidoCentimos y preciosPendientes. Android puede filtrar por dia y dibujar las paradas por orden. Para quitar, mover o reordenar una parada, modifica la lista y envía el documento completo a PUT /itinerarios/{id}. Para un plan vacío envía paradas: []. El plan manual permite exceder el presupuesto; la pantalla puede mostrar la diferencia. La última edición confirmada de un mismo usuario prevalece.

## Viaje automático

POST /itinerarios/propuestas recibe:

```json
{"fechaInicio":"2027-01-10","dias":2,"presupuestoCentimos":15000,"categorias":[1,2]}
```

Devuelve de cero a dos opciones distintas. ECONOMICA prioriza precios bajos; VARIADA prioriza intereses y diversidad de categorías. El cálculo considera una unidad de cada precio conocido, cuenta los gratuitos, excluye precios desconocidos y reparte hasta tres paradas por día. Incluye subtotales y saldo. Son propuestas de actividades; no calculan tránsito, horarios efectivos, disponibilidad ni reservas.

La propuesta es una vista previa. Para guardarla, deja que el usuario la edite y envía nombre, fechaInicio, dias, presupuestoCentimos y `paradas.map(p => ({dia:p.dia,lugarId:p.lugarId}))` a POST /itinerarios. Si no hay lugares que quepan en el presupuesto, opciones será [].

## Prueba de aceptación entre dos dispositivos

1. Registra una cuenta en el teléfono A e inicia sesión en B con las mismas credenciales.
2. Desde una cuenta responsable crea un negocio. Comprueba como visitante que aparece en Explorar después de la publicación.
3. Guarda el negocio en un itinerario en A, abre el mismo plan desde B y verifica el orden del mapa.
4. Inicia sesión en B como otra persona. Los itinerarios del primer usuario deben quedar fuera de su lista y la lectura directa del ID ajeno debe responder 404.
