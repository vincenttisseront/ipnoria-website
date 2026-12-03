export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  // nosemgrep: scanoria-js-sql-concat -- fragment SQL constant du code, valeurs passées en paramètres ($n)
  const r = await useDb().query(
    `SELECT ${REFERENCE_PUBLIC}, r.story, r.published, r.position, r.authorized_by AS "authorizedBy", to_char(r.authorized_at, 'YYYY-MM-DD') AS "authorizedAt"
       FROM customer_references r ORDER BY r.position, r.name`,
  )
  return r.rows
})
