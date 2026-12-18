import { handleBatteryRequest, readOnlyClient } from '@mpp/inngest-functions/vision-battery'
import { createClient } from '@supabase/supabase-js'

// Temporary measurement route. It answers only on a Vercel preview deploy and
// only with the VISION_BATTERY_TOKEN header (404 otherwise, checked first). It
// writes to no database: the row goes back as JSON and the runner saves it.
const STAGING_SUPABASE_URL = 'https://xitugspwfxkcluxvrdeg.supabase.co'

export const runtime = 'nodejs'
export const maxDuration = 300

export const POST = (request: Request) =>
  handleBatteryRequest(request, {
    env: process.env,
    createDeps() {
      const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(
        /\/$/,
        '',
      )
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY
      if (url !== STAGING_SUPABASE_URL || !key) throw new Error('battery unavailable')
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      return { client, calcClient: readOnlyClient(client), fetch: globalThis.fetch }
    },
  })
