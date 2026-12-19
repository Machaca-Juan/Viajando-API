CREATE TABLE IF NOT EXISTS guias_atractivos (
  lugarId INT UNSIGNED PRIMARY KEY,
  altitudMetros SMALLINT UNSIGNED NULL,
  temperaturaMinC TINYINT NULL,
  temperaturaMaxC TINYINT NULL,
  referenciaTemperatura VARCHAR(120) NULL,
  mejorEpoca VARCHAR(150) NULL,
  duracionVisitaMinutos SMALLINT UNSIGNED NULL,
  comoLlegar VARCHAR(1000) NULL,
  accesibilidad VARCHAR(600) NULL,
  reservasOPermisos VARCHAR(500) NULL,
  fuenteUrl VARCHAR(800) NULL,
  actualizadoEn DATETIME NOT NULL,
  FOREIGN KEY (lugarId) REFERENCES lugares(id) ON DELETE CASCADE,
  CHECK (temperaturaMinC IS NULL OR temperaturaMaxC IS NULL OR temperaturaMinC <= temperaturaMaxC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS actividades_atractivos (
  lugarId INT UNSIGNED NOT NULL,
  orden TINYINT UNSIGNED NOT NULL,
  titulo VARCHAR(100) NOT NULL,
  descripcion VARCHAR(600) NULL,
  duracionMinutos SMALLINT UNSIGNED NULL,
  PRIMARY KEY (lugarId,orden),
  FOREIGN KEY (lugarId) REFERENCES guias_atractivos(lugarId) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS recomendaciones_atractivos (
  lugarId INT UNSIGNED NOT NULL,
  orden TINYINT UNSIGNED NOT NULL,
  texto VARCHAR(500) NOT NULL,
  PRIMARY KEY (lugarId,orden),
  FOREIGN KEY (lugarId) REFERENCES guias_atractivos(lugarId) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
