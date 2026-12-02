-- Retroceso conservador: conserva esquema y datos (regla aditiva del departamento).
-- 1. Volver al artefacto anterior de la función / retirar la ruta biblioteca en neon.ts.
-- 2. No ejecutar DROP ni borrar filas: el despliegue anterior no conoce este esquema aislado.
-- 3. Si hay tareas en curso, esperar su cierre antes de reemplazar el artefacto.
-- Una futura recuperación vuelve a aplicar 001_biblioteca.sql idempotentemente.
BEGIN;
SELECT 'Retroceso sin destrucción: restaurar el artefacto de aplicación anterior.' AS procedimiento;
COMMIT;
