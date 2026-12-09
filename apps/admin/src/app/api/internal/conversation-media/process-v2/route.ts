import type { Database } from '@mpp/db'
import { createPrivateMediaTransportHandler } from '@mpp/inngest-functions/private-media-processing-transport'
import { createClient } from '@supabase/supabase-js'
import {
  isAllowedPrivateMediaRequest,
  privateMediaSupabaseOrigin as origin,
} from '@/lib/mobile-api/private-media-egress-policy'

const handle = createPrivateMediaTransportHandler({
  env: process.env,
  createClient({ signal, assertActive }) {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!key) throw Error('Private processing unavailable')
    return createClient<Database>(origin, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        async fetch(input, init) {
          assertActive()
          const request = new Request(input, init)
          if (!isAllowedPrivateMediaRequest(request)) throw Error('Private processing unavailable')
          const reply = await fetch(request, {
            signal: AbortSignal.any([signal, request.signal]),
            redirect: 'error',
          })
          assertActive()
          return reply
        },
      },
    })
  },
})

export const runtime = 'nodejs'
export const maxDuration = 300
export const POST = (request: Request) => handle(request)
