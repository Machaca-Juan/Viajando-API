CREATE TABLE IF NOT EXISTS tipos_categorias_ofertas (
  categoriaId INT UNSIGNED NOT NULL,
  subtipo ENUM('BIEN','SERVICIO') NOT NULL,
  PRIMARY KEY (categoriaId,subtipo),
  FOREIGN KEY (categoriaId) REFERENCES categorias_ofertas(categoriaId) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT INTO categorias(nombre) VALUES ('Productos envasados'),('Ropa y equipo de viaje'),('Productos de cuidado personal')
ON DUPLICATE KEY UPDATE nombre=categorias.nombre;

INSERT INTO categorias_ofertas(categoriaId,nombre,orden)
SELECT id,nombre, CASE nombre WHEN 'Productos envasados' THEN 55 WHEN 'Ropa y equipo de viaje' THEN 56 ELSE 57 END
FROM categorias WHERE nombre IN ('Productos envasados','Ropa y equipo de viaje','Productos de cuidado personal')
ON DUPLICATE KEY UPDATE nombre=categorias_ofertas.nombre;

INSERT INTO tipos_categorias_ofertas(categoriaId,subtipo)
SELECT c.categoriaId,'BIEN' FROM categorias_ofertas c JOIN categorias registro ON c.categoriaId=registro.id
WHERE registro.nombre IN ('Compras y artesanías','Productos envasados','Ropa y equipo de viaje','Productos de cuidado personal','Otra oferta')
ON DUPLICATE KEY UPDATE subtipo=tipos_categorias_ofertas.subtipo;

INSERT INTO tipos_categorias_ofertas(categoriaId,subtipo)
SELECT c.categoriaId,'SERVICIO' FROM categorias_ofertas c JOIN categorias registro ON c.categoriaId=registro.id
WHERE registro.nombre NOT IN ('Compras y artesanías','Productos envasados','Ropa y equipo de viaje','Productos de cuidado personal')
ON DUPLICATE KEY UPDATE subtipo=tipos_categorias_ofertas.subtipo;

ALTER TABLE lugares MODIFY unidadPrecio ENUM('PERSONA','NOCHE','CONSUMO','ENTRADA','UNIDAD','PAQUETE','KILO','HORA','VIAJE','SERVICIO') DEFAULT NULL;

SET @add_modalidad = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='lugares' AND COLUMN_NAME='modalidad'),
  'SELECT 1',
  'ALTER TABLE lugares ADD COLUMN modalidad ENUM(''RECOJO'',''ENVIO'',''RECOJO_Y_ENVIO'',''CON_RESERVA'',''SIN_RESERVA'') NULL'
);
PREPARE add_modalidad FROM @add_modalidad;
EXECUTE add_modalidad;
DEALLOCATE PREPARE add_modalidad;

CREATE TABLE IF NOT EXISTS fotos_lugares (
  lugarId INT UNSIGNED PRIMARY KEY,
  contenido MEDIUMBLOB NOT NULL,
  FOREIGN KEY (lugarId) REFERENCES lugares(id) ON DELETE CASCADE
) ENGINE=InnoDB;
