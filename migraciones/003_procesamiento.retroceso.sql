-- Retroceso conservador: deshabilitar el trigger de procesamiento y desplegar
-- la revisión anterior. Conservar columnas, índice y trabajos para no perder
-- ingestas, intentos ni arrendamientos. No ejecutar DROP ni borrar filas.
SELECT 'Deshabilitar el trigger procesar-ingestas antes del retroceso del código.' AS procedimiento;
