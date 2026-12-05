-- Conservar solicitudes y bloqueos para evitar reactivar cuentas en eliminación.
-- Restaurar el artefacto anterior sólo tras resolver las solicitudes pendientes.
BEGIN;
SELECT 'Retroceso preservador: no borrar solicitudes ni reactivar usuarios.' AS procedimiento;
COMMIT;
