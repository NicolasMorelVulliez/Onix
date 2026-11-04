/**
 * Who can use Onix. Everything lives in the owner's space (users/{OWNER}); only the owner and the
 * Google accounts in ALLOWED_EMAILS get in, and they all see that same space. firestore.rules and
 * the /api functions enforce it; the app only shows it. A uid isn't a secret (it can't be used to
 * sign in), so it can live in the code.
 *
 * Keep OWNER and ALLOWED_EMAILS in sync with firestore.rules (a test checks it).
 */
export const OWNER = '6uwvd6RHyMhce5F5GOSDRuUMLRj1'

export const ALLOWED_EMAILS = ['nicolasmorelvulliez2002@gmail.com', 'nicolas@egosystems.net', 'nicomorel2002@gmail.com']

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

/** The owner, or a verified Google account from ALLOWED_EMAILS. */
export const isAllowed = (user: { uid: string; email?: string | null; verified: boolean }) =>
  user.uid === OWNER || (user.verified && !!user.email && ALLOWED_EMAILS.includes(normalizeEmail(user.email)))
