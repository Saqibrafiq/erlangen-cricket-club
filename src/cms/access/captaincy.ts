import type { PayloadRequest } from 'payload'

import { getOwnPlayerId, relationId } from './roles'

const CACHE_KEY = 'captainedCompetitionIds'
/** No player captains more than one squad a season; a few seasons of history at most. */
const MAX_SQUADS = 20

/**
 * The competitions whose season squad the member leads (app ADR-0008): as its captain, or as its
 * vice-captain while the Board has them stand in. Looked up once per request; empty for a member
 * without a linked player.
 */
export async function getCaptainedCompetitionIds(
  req: PayloadRequest,
): Promise<(number | string)[]> {
  const cached = req.context[CACHE_KEY]
  if (Array.isArray(cached)) return cached as (number | string)[]

  const playerId = getOwnPlayerId(req.user)
  let ids: (number | string)[] = []
  if (playerId !== null) {
    const { docs } = await req.payload.find({
      collection: 'season-squads',
      where: {
        or: [
          { captain: { equals: playerId } },
          {
            and: [
              { viceCaptain: { equals: playerId } },
              { isViceCaptainStandingIn: { equals: true } },
            ],
          },
        ],
      },
      depth: 0,
      limit: MAX_SQUADS,
      overrideAccess: true,
      req,
    })
    ids = docs.map((doc) => relationId(doc.competition)).filter((id) => id !== null)
  }
  req.context[CACHE_KEY] = ids
  return ids
}

/** Whether the member leads any season squad: practices are the club's, so any captain checks in. */
export async function isSquadCaptain(req: PayloadRequest): Promise<boolean> {
  return (await getCaptainedCompetitionIds(req)).length > 0
}
