import { describe, expect, it } from 'vitest'
process.env.SUPABASE_URL ||= 'https://stub.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'stub-service-role-key'
const { isMissingObject } = await import('../storage.js')

describe('purge_media: a missing object is success', () => {
  it('reads the 400 + NoSuchKey body Supabase Storage returns (prod Aug failures)', () => {
    expect(isMissingObject('{"statusCode":"404","error":"not_found","message":"Object not found","code":"NoSuchKey"}')).toBe(true)
  })
  it('still fails on a real error', () => {
    expect(isMissingObject('{"statusCode":"403","error":"Unauthorized","message":"denied"}')).toBe(false)
    expect(isMissingObject('gateway timeout')).toBe(false)
  })
})
