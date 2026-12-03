// Références publiées, dans l'ordre choisi par l'équipe
export default defineEventHandler(async () => {
  if (!hasDb()) return []
  // nosemgrep: scanoria-js-sql-concat -- fragment SQL constant du code, valeurs passées en paramètres ($n)
  const r = await useDb().query(`SELECT ${REFERENCE_PUBLIC} FROM customer_references r WHERE r.published ORDER BY r.position, r.name`)
  return r.rows
})
