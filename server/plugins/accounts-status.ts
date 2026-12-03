// Au démarrage : dit dans le journal si les comptes utilisateurs sont actifs, et sinon ce qui manque.
// (La page de connexion répond 404 tant que les comptes sont désactivés : sans cette ligne, la cause est invisible.)
export default defineNitroPlugin(() => {
  if (import.meta.prerender) return
  if (accountsEnabled()) {
    console.info(`[comptes] actifs${accountsMailless() ? ' (comptes locaux : pas de SMTP, adresses non vérifiées, pas de réinitialisation par e-mail)' : ''}`)
    return
  }
  const { accounts } = useRuntimeConfig()
  const missing = [
    hasDb() ? '' : 'base de données (NUXT_DATABASE_URL)',
    String(accounts.secret).length >= 32 ? '' : 'NUXT_ACCOUNTS_SECRET (32 caractères au moins)',
    hasSmtp() || String(accounts.withoutMail) === 'true' ? '' : 'SMTP (NUXT_SMTP_HOST et NUXT_SMTP_FROM) ou NUXT_ACCOUNTS_WITHOUT_MAIL=true',
  ].filter(Boolean)
  console.warn(`[comptes] désactivés : il manque ${missing.join(' ; ')}`)
})
