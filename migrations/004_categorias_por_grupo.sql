CREATE TABLE IF NOT EXISTS categorias_lugares (
  categoriaId INT UNSIGNED PRIMARY KEY,
  nombre VARCHAR(80) NOT NULL,
  orden SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  FOREIGN KEY (categoriaId) REFERENCES categorias(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categorias_ofertas (
  categoriaId INT UNSIGNED PRIMARY KEY,
  nombre VARCHAR(80) NOT NULL,
  orden SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  permitePersonalizada BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (categoriaId) REFERENCES categorias(id)
) ENGINE=InnoDB;

INSERT INTO categorias (nombre) VALUES
  ('Naturaleza'),('Cultura'),('Paseos y actividades'),('Pueblos y plazas'),('Otros lugares turísticos'),
  ('Alojamiento'),('Gastronomía'),('Transporte y alquiler'),('Tours y guías'),
  ('Compras y artesanías'),('Salud y bienestar'),('Servicios para viajeros'),('Otra oferta')
ON DUPLICATE KEY UPDATE nombre = categorias.nombre;

INSERT INTO categorias_lugares (categoriaId,nombre,orden)
SELECT c.id,m.etiqueta,m.posicion
FROM categorias c JOIN (
  SELECT 'Naturaleza' AS clave,'Naturaleza y miradores' AS etiqueta,10 AS posicion
  UNION ALL SELECT 'Cultura','Historia y cultura',20
  UNION ALL SELECT 'Paseos y actividades','Paseos y actividades',30
  UNION ALL SELECT 'Pueblos y plazas','Pueblos y plazas',40
  UNION ALL SELECT 'Otros lugares turísticos','Otros lugares turísticos',200
) m ON m.clave=c.nombre
ON DUPLICATE KEY UPDATE nombre = categorias_lugares.nombre;

INSERT INTO categorias_ofertas (categoriaId,nombre,orden,permitePersonalizada)
SELECT c.id,m.etiqueta,m.posicion,m.personalizada
FROM categorias c JOIN (
  SELECT 'Alojamiento' AS clave,'Hospedaje' AS etiqueta,10 AS posicion,0 AS personalizada
  UNION ALL SELECT 'Gastronomía','Comida y bebidas',20,0
  UNION ALL SELECT 'Transporte y alquiler','Transporte y alquiler',30,0
  UNION ALL SELECT 'Tours y guías','Tours y guías',40,0
  UNION ALL SELECT 'Compras y artesanías','Compras y artesanías',50,0
  UNION ALL SELECT 'Salud y bienestar','Salud y bienestar',60,0
  UNION ALL SELECT 'Servicios para viajeros','Servicios para viajeros',70,0
  UNION ALL SELECT 'Otra oferta','Otro',200,1
) m ON m.clave=c.nombre
ON DUPLICATE KEY UPDATE nombre = categorias_ofertas.nombre;

SET @ampliar_ofertas = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lugares' AND COLUMN_NAME = 'categoriaPersonalizada'
  ),
  'SELECT 1',
  'ALTER TABLE lugares ADD COLUMN categoriaPersonalizada VARCHAR(80) NULL'
);
PREPARE ampliar_ofertas FROM @ampliar_ofertas;
EXECUTE ampliar_ofertas;
DEALLOCATE PREPARE ampliar_ofertas;
