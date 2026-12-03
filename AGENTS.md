# Biblioteca Inteligente — app y backend Neon

- Conservar la arquitectura y el diseño existentes. Este repositorio es un
  componente del departamento `biblioteca-inteligente`; su integración
  central sigue el estado documentado en `docs/FEDERACION-QUANTUMHIVE.md`.
- Antes de cambiar código, verificar rama y estado Git, consultar
  `graphify query "el alcance del cambio"` y leer README y contratos
  relevantes. Trabajar en ramas `quantumcore/*`, sin modificar `main`.
- Tras cambios de código, ejecutar `npm run verificar:cambios`: tipos,
  pruebas y grafo AST local actualizado. Revisar el diff generado y
  conservar el grafo aislado de los otros repositorios. La extracción
  semántica de documentación requiere excluir entradas privadas.
- Preservar cookies, enlaces pendientes y colas de cada cuenta. No borrar
  archivos, almacenamiento o datos sin una orden explícita de Sergio.
- No subir `.env`, `.data`, cookies, credenciales, catálogos personales ni
  conversaciones a Git, Graphify o QuantumCore. Los hitos federados usan
  sólo referencias y métricas agregadas, mediante su contrato autorizado.
- No declarar operativos el análisis audiovisual, el recorrido Android o
  la federación con pruebas simuladas. Separar compilación, navegador,
  servicios reales y aceptación en el dispositivo.
- Publicar sólo con autorización. Usar `npm run build:publicacion`,
  comprobar secretos del artefacto y confirmar que `/version.json` coincide
  con el commit subido. La actualización conserva el mismo origen e ID.
- No habilitar consumo pago de modelos ni quitar sus protecciones de
  presupuesto por haber recibido únicamente una clave de API.
