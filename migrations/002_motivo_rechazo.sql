SET @agregar_motivo_rechazo = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lugares' AND COLUMN_NAME = 'motivoRechazo'
  ),
  'SELECT 1',
  'ALTER TABLE lugares ADD COLUMN motivoRechazo VARCHAR(500) NULL'
);
PREPARE agregar_motivo_rechazo FROM @agregar_motivo_rechazo;
EXECUTE agregar_motivo_rechazo;
DEALLOCATE PREPARE agregar_motivo_rechazo;
