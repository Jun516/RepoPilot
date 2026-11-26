import { createSiteContext, createDatabaseClient, requireUser, errorResponse, BackendError } from './_qoder/backend.mjs'
import { application } from './app.mjs'

const handle = application({ db: createDatabaseClient(), requireUser, BackendError })

Deno.serve(async (request: Request) => {
  let context: { requestId?: string } | undefined
  try {
    context = createSiteContext(request)
    return await handle(context)
  } catch (error) {
    return errorResponse(error, context?.requestId)
  }
})