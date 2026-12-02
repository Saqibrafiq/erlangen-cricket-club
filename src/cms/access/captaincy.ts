import type { PayloadRequest } from 'payload'

import { getOwnPlayerId, relationId } from './roles'

const CACHE_KEY = 'captaincy'
/** No player captains more than one squad a season; a few seasons of history at most. */
const MAX_SQUADS = 20

type Id = number | string

/** What a member leads, by the season squads they captain (app ADR-0008). */
export type Captaincy = {
  /** The competitions of those squads: their matches are the captain's. */
  competitionIds: Id[]
  /** The ECC teams of those squads: their weekly practices are the captain's. */
  teamIds: Id[]
}

const NONE: Captaincy = { competitionIds: [], teamIds: [] }

function isCaptaincy(value: unknown): value is Captaincy {
  return typeof value === 'object' && value !== null && 'competitionIds' in value
}

const ids = (values: readonly unknown[]) => [
  ...new Set(values.map(relationId).filter((id) => id !== null)),
]

/**
 * The season squads a member leads (app ADR-0008): as captain, or as vice-captain while the Board
 * has them stand in. Looked up once per request; nothing for a member without a linked player.
 */
export async function getCaptaincy(req: PayloadRequest): Promise<Captaincy> {
  const cached = req.context[CACHE_KEY]
  if (isCaptaincy(cached)) return cached

  const playerId = getOwnPlayerId(req.user)
  let captaincy = NONE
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
    captaincy = {
      competitionIds: ids(docs.map((doc) => doc.competition)),
      teamIds: ids(docs.map((doc) => doc.team)),
    }
  }
  req.context[CACHE_KEY] = captaincy
  return captaincy
}

/** The competitions whose season squad the member leads: those matches are theirs. */
export async function getCaptainedCompetitionIds(req: PayloadRequest): Promise<Id[]> {
  return (await getCaptaincy(req)).competitionIds
}

/** The ECC teams whose squads the member leads: each team's weekly practice is its captains'. */
export async function getCaptainedTeamIds(req: PayloadRequest): Promise<Id[]> {
  return (await getCaptaincy(req)).teamIds
}

/** Whether the member leads any season squad (captains see every squad and all attendance). */
export async function isSquadCaptain(req: PayloadRequest): Promise<boolean> {
  return (await getCaptainedCompetitionIds(req)).length > 0
}
