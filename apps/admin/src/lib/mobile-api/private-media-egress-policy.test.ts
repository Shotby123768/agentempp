import { expect, it } from 'vitest'
import { isAllowedPrivateMediaRequest } from './private-media-egress-policy'

const base = 'https://xitugspwfxkcluxvrdeg.supabase.co'
const on = { VISION_OBSERVABILITY_ENABLED: 'true' }
const call = (method: string, path: string, env: Record<string, string> = {}) =>
  isAllowedPrivateMediaRequest(new Request(base + path, { method }), env)
const uuid = '11111111-1111-4111-8111-111111111111'

it('keeps the closed list that existed before the observation write', () => {
  expect(call('POST', '/rest/v1/rpc/claim_conversation_media_processing_job_v2')).toBe(true)
  expect(call('POST', '/rest/v1/rpc/some_other_rpc')).toBe(false)
  expect(call('GET', '/rest/v1/global_config?key=like.vision.%25&select=key,value')).toBe(true)
  expect(call('GET', '/rest/v1/global_config?select=*')).toBe(false)
  expect(call('GET', `/storage/v1/object/meal-photos/conversation-v2/${uuid}/${uuid}.jpg`)).toBe(
    true,
  )
  expect(call('GET', `/storage/v1/object/other-bucket/conversation-v2/${uuid}/${uuid}.jpg`)).toBe(
    false,
  )
  expect(call('DELETE', '/rest/v1/users')).toBe(false)
  expect(
    isAllowedPrivateMediaRequest(
      new Request('https://example.com/rest/v1/rpc/x', { method: 'POST' }),
      on,
    ),
  ).toBe(false)
})

it('allows the reading-log INSERT only when the observability switch is on', () => {
  expect(call('POST', '/rest/v1/vision_readings', on)).toBe(true)
  expect(call('POST', '/rest/v1/vision_readings')).toBe(false)
  expect(call('POST', '/rest/v1/vision_readings', { VISION_OBSERVABILITY_ENABLED: 'false' })).toBe(
    false,
  )
})

it('refuses everything else on that table or next to it, even with the switch on', () => {
  expect(call('GET', '/rest/v1/vision_readings', on)).toBe(false)
  expect(call('PATCH', '/rest/v1/vision_readings', on)).toBe(false)
  expect(call('DELETE', '/rest/v1/vision_readings', on)).toBe(false)
  expect(call('POST', '/rest/v1/vision_readings?on_conflict=reading_id', on)).toBe(false)
  expect(call('POST', '/rest/v1/vision_readings?select=*', on)).toBe(false)
  expect(call('POST', '/rest/v1/vision_reading_outcomes', on)).toBe(false)
  expect(call('POST', '/rest/v1/vision_readings/extra', on)).toBe(false)
  expect(call('POST', '/rest/v1/users', on)).toBe(false)
})

it('refuses an upsert asked by header, another schema, and odd paths', () => {
  const post = (path: string, headers: Record<string, string> = {}) =>
    isAllowedPrivateMediaRequest(new Request(base + path, { method: 'POST', headers }), on)
  expect(post('/rest/v1/vision_readings', { prefer: 'return=minimal' })).toBe(true)
  expect(post('/rest/v1/vision_readings', { 'content-profile': 'public' })).toBe(true)
  expect(post('/rest/v1/vision_readings', { prefer: 'resolution=merge-duplicates' })).toBe(false)
  expect(
    post('/rest/v1/vision_readings', { prefer: 'return=minimal, resolution=ignore-duplicates' }),
  ).toBe(false)
  expect(post('/rest/v1/vision_readings', { 'content-profile': 'private' })).toBe(false)
  expect(post('/rest/v1/vision_readings', { 'accept-profile': 'private' })).toBe(false)
  expect(post('/rest/v1/vision_readings/')).toBe(false)
  expect(post('//rest/v1/vision_readings')).toBe(false)
  expect(post('/rest/v1/Vision_Readings')).toBe(false)
  // The URL is normalised before it is checked and before it is sent.
  expect(post('/rest/v1/%2e/vision_readings')).toBe(true)
})
