import type { User } from 'firebase/auth'
import { ALLOWED_EMAILS, isAllowed, OWNER } from '../../shared/access'

export { ALLOWED_EMAILS, OWNER }

/** Whether this account may use Onix: the owner or one of the allowed accounts (shared/access.ts). */
export const checkAccess = (user: User) => isAllowed({ uid: user.uid, email: user.email, verified: user.emailVerified })
