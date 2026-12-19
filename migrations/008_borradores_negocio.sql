CREATE TABLE IF NOT EXISTS borradores_negocio (
  solicitudId INT UNSIGNED PRIMARY KEY,
  datos JSON NOT NULL,
  negocioId INT UNSIGNED UNIQUE,
  FOREIGN KEY (solicitudId) REFERENCES solicitudes(id),
  FOREIGN KEY (negocioId) REFERENCES lugares(id)
) ENGINE=InnoDB;
