import { clientBundle } from '../../client/tsdown.client.ts'

/** Host command entry plus the browser half that opens the spec document. */
export default clientBundle(
  import.meta.dirname,
  ['lib/types/index.js'],
  { hostPhase: true },
)
