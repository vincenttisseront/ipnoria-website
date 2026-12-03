import { forgotSchema } from '#shared/account'

// Mot de passe oublié : toujours la même réponse ; lien envoyé seulement si le compte existe.
export default defineEventHandler(async (event) => {
  requireAccounts()
  assertSameOrigin(event)
  // Sans SMTP, aucun lien ne peut partir : le dire plutôt que de promettre un e-mail qui n'arrivera pas.
  if (accountsMailless()) throw fail(503, 'mailless')
  const { email, pow } = await readJson(event, forgotSchema)
  await verifyPow(event, pow)
  const r = await useDb().query('SELECT id::text, email, locale FROM users WHERE lower(email) = $1', [email])
  const u = r.rows[0]
  if (u) {
    const token = await issueToken(u.id, 'reset', 1)
    await mailReset(u.email, u.locale, token).catch(err => console.error('[account]', err.message))
  }
  return { ok: true }
})
