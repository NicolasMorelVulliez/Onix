import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ALLOWED_EMAILS, isAllowed, normalizeEmail, OWNER } from '../shared/access.js'

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')

describe('access', () => {
  it('uses the same owner and accounts in the app, the API and firestore.rules', () => {
    expect(rules).toContain(`return '${OWNER}';`)
    expect(rules.match(/return '([\w-]{20,})';/g)).toHaveLength(1)
    expect(rules).toContain(`return [${ALLOWED_EMAILS.map((e) => `'${e}'`).join(', ')}];`)
  })

  it('only opens the owner space, and only to allowed accounts', () => {
    expect(rules).toMatch(/match \/users\/\{space\}\/\{table\}\/\{id\} \{\s*allow read, write: if space == ownerId\(\) && isMember\(\);/)
    // No other paths are open.
    expect(rules.match(/allow /g)).toHaveLength(1)
  })

  it('lets in the owner and verified allowed accounts only', () => {
    expect(isAllowed({ uid: OWNER, email: null, verified: false })).toBe(true)
    expect(isAllowed({ uid: 'x', email: ` ${ALLOWED_EMAILS[1].toUpperCase()} `, verified: true })).toBe(true)
    expect(isAllowed({ uid: 'x', email: ALLOWED_EMAILS[1], verified: false })).toBe(false)
    expect(isAllowed({ uid: 'x', email: 'otro@gmail.com', verified: true })).toBe(false)
  })

  it('normalizes emails', () => {
    expect(normalizeEmail('  Nico@Gmail.com ')).toBe('nico@gmail.com')
  })
})
