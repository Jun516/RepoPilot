import { createSiteContext, errorResponse } from './_qoder/backend.mjs'
import { application } from './app.mjs'

const handle = application()

Deno.serve(async (request: Request) => {
  let context: { requestId?: string } | undefined
  try {
    context = createSiteContext(request)
    return await handle(context)
  } catch (error) {
    return errorResponse(error, context?.requestId)
  }
})