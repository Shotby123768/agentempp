/**
 * Closed list of what the private media worker may ask of Supabase. Anything
 * else is refused before it leaves the process (fail closed).
 */
const origin = 'https://xitugspwfxkcluxvrdeg.supabase.co'
const allowedRpc = new Set([
  'register_conversation_media_processing_transport_v2',
  'claim_conversation_media_processing_job_v2',
  'validate_conversation_media_processing_job_v2',
  'complete_conversation_media_processing_job_v2',
  'claim_conversation_media_processing_v2',
  'get_conversation_media_asset_v2',
  'complete_conversation_media_processing_v2',
  'fail_conversation_media_processing_v2',
])

export const privateMediaSupabaseOrigin = origin

export function isAllowedPrivateMediaRequest(
  request: Request,
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  const url = new URL(request.url)
  if (url.origin !== origin) return false
  const rpc =
    request.method === 'POST' &&
    url.pathname.startsWith('/rest/v1/rpc/') &&
    allowedRpc.has(url.pathname.slice('/rest/v1/rpc/'.length))
  const config =
    request.method === 'GET' &&
    ((url.pathname === '/rest/v1/global_config' &&
      url.searchParams.get('key') === 'like.vision.%' &&
      url.searchParams.get('select') === 'key,value') ||
      (url.pathname === '/rest/v1/agent_rules' &&
        url.searchParams.get('slug') === 'like.vision-%' &&
        url.searchParams.get('status') === 'eq.active' &&
        url.searchParams.get('select') === 'slug,content'))
  const media =
    request.method === 'GET' &&
    /^\/storage\/v1\/object\/(?:meal-photos|audio-notes)\/conversation-v2\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp|heic|heif|mp3|m4a|aac|wav|ogg)$/.test(
      url.pathname,
    )
  // Measurement only: one append-only INSERT into the vision reading log, and
  // only where the observability switch is explicitly on. No query string (no
  // filter, on_conflict or columns), no upsert asked by header, and the default
  // schema only. The database grants (INSERT only) and the append-only trigger
  // are a second layer, not the first.
  const prefer = request.headers.get('prefer') ?? ''
  const schemaHeaders = ['content-profile', 'accept-profile'].every((name) => {
    const value = request.headers.get(name)
    return value === null || value === 'public'
  })
  const observation =
    env.VISION_OBSERVABILITY_ENABLED === 'true' &&
    request.method === 'POST' &&
    url.pathname === '/rest/v1/vision_readings' &&
    url.search === '' &&
    !/resolution\s*=/i.test(prefer) &&
    schemaHeaders
  return rpc || config || media || observation
}
