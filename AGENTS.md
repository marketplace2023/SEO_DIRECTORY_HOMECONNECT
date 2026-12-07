# Datos de muestra de Home Connect

- Al agregar una tabla visible en los paneles de propietario, contratista o superadministración, agrega en el mismo cambio al menos una fila de ejemplo representativa y verifica que la tabla la renderiza.
- Usa los escenarios compartidos de `server/database/sample-scenario.ts` y `server/database/sample-workspace.ts`. Para Facturación SaaS, amplía `server/database/sample-saas.ts`. Vincula los ejemplos con las solicitudes, expedientes y cuentas de demostración existentes para que se puedan abrir sus detalles.
- Añade la comprobación de la tabla a `tests/workspace-samples.spec.ts`, o a la prueba de la vista cuando el ejemplo requiera un filtro, una pestaña o un detalle.
- Incorpora los ejemplos nuevos con una clave de carga propia en la sesión local de demostración. Usa identificadores estables y conserva los registros existentes y los cambios hechos desde la interfaz. Mantén los ejemplos fuera de producción y de las sesiones independientes.
- Identifica los ejemplos como ficticios. Para tablas que dependen de integraciones externas, muestra una simulación identificada en la demo y conserva el estado real de la conexión. Evita credenciales, envíos externos y cobros reales en los ejemplos.
