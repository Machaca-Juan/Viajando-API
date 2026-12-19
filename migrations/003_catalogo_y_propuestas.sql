SET @ampliar_catalogo = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lugares' AND COLUMN_NAME = 'subtipo'
  ),
  'SELECT 1',
  'ALTER TABLE lugares
    ADD COLUMN subtipo ENUM(''ATRACTIVO_TURISTICO'',''FESTIVIDAD'',''EVENTO_CULTURAL'',''BIEN'',''SERVICIO'') NULL,
    ADD COLUMN fechaInicio DATE NULL,
    ADD COLUMN fechaFin DATE NULL,
    ADD COLUMN propuestoPorId INT UNSIGNED NULL,
    ADD COLUMN mostrarCredito BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT fk_lugares_proponente FOREIGN KEY (propuestoPorId) REFERENCES usuarios(id),
    ADD INDEX idx_lugares_tipo_estado_subtipo (tipo,estado,subtipo)'
);
PREPARE ampliar_catalogo FROM @ampliar_catalogo;
EXECUTE ampliar_catalogo;
DEALLOCATE PREPARE ampliar_catalogo;

UPDATE lugares
SET subtipo = CASE tipo
  WHEN 'ATRACTIVO' THEN 'ATRACTIVO_TURISTICO'
  WHEN 'NEGOCIO' THEN 'SERVICIO'
END
WHERE subtipo IS NULL;
