import { Agent, fetch as get } from 'undici'

// Links into mainland China sometimes hang while connecting, and a retry goes straight through.
// So: notice quickly, try again on a fresh connection. Retrying is safe because a request that
// never connected was never sent. Idle connections are dropped, since a paused serverless
// function wakes up holding dead ones.
const agent = () => new Agent({ connect: { timeout: 2500, family: 4 }, keepAliveTimeout: 1000, keepAliveMaxTimeout: 1000, headersTimeout: 170_000, bodyTimeout: 60_000 })
let shared = agent()
const unsent = /^(UND_ERR_CONNECT_TIMEOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH)$/

export async function dial(url, options, tries = 8) {
  for (let n = 1; ; n++) {
    try { return await get(url, { ...options, dispatcher: shared }) } catch (e) {
      if (options?.signal?.aborted || n >= tries || !unsent.test(e.cause?.code || '')) throw e
      shared = agent()
      await new Promise(r => setTimeout(r, 100 * n))
    }
  }
}
