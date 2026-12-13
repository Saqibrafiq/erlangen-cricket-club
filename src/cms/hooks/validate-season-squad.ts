import { APIError, type CollectionBeforeChangeHook, type PayloadRequest } from 'payload'

import { relationId } from '../access/roles'

const BAD_REQUEST = 400
/** Up to 20 overs an innings is a T20 competition; more is a one-day (50-over) one. */
const T20_MAX_OVERS = 20
/** A season has four competitions, and a squad about fifteen players: far below these. */
const MAX_COMPETITIONS = 50
const MAX_PLAYERS = 200

type SquadFields = {
  competition?: unknown
  players?: unknown
  captain?: unknown
  viceCaptain?: unknown
  isViceCaptainStandingIn?: unknown
}

function ids(values: unknown): (number | string)[] {
  if (!Array.isArray(values)) return []
  return values.map(relationId).filter((id): id is number | string => id !== null)
}

export type CompetitionFormat = 't20' | 'one-day'

const FORMAT_NAMES: Record<CompetitionFormat, string> = { t20: 'T20', 'one-day': '50-over' }

/** A competition's format, by its overs an innings (app ADR-0008). */
export function getCompetitionFormat(maxOvers: number): CompetitionFormat {
  return maxOvers <= T20_MAX_OVERS ? 't20' : 'one-day'
}

/**
 * The other squads of the same season and format (a player may be in one T20 and one 50-over
 * squad), by the competitions of that season in the squad's format.
 */
async function otherSquadsOfFormat(
  req: PayloadRequest,
  competitionId: number | string,
  ownId: number | string | undefined,
) {
  const competition = await req.payload.findByID({
    collection: 'competitions',
    id: competitionId,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const format = getCompetitionFormat(competition.maxOvers)
  const { docs: seasonCompetitions } = await req.payload.find({
    collection: 'competitions',
    where: { season: { equals: competition.season } },
    depth: 0,
    limit: MAX_COMPETITIONS,
    overrideAccess: true,
    req,
  })
  const sameFormat = seasonCompetitions.filter(
    (doc) => getCompetitionFormat(doc.maxOvers) === format,
  )
  const { docs } = await req.payload.find({
    collection: 'season-squads',
    where: {
      and: [
        { competition: { in: sameFormat.map((doc) => doc.id) } },
        ...(ownId === undefined ? [] : [{ id: { not_equals: ownId } }]),
      ],
    },
    depth: 0,
    limit: MAX_COMPETITIONS,
    overrideAccess: true,
    req,
  })
  return { format, others: docs }
}

async function namesOf(req: PayloadRequest, playerIds: readonly (number | string)[]) {
  const { docs } = await req.payload.find({
    collection: 'players',
    where: { id: { in: playerIds } },
    depth: 0,
    limit: MAX_PLAYERS,
    overrideAccess: true,
    req,
  })
  return docs.map((doc) => doc.name).join(', ')
}

/**
 * A season squad as the club runs it (app ADR-0008): every player in one squad of each format a
 * season at most (one T20 and one 50-over squad); its captain and vice-captain are players of the squad, and not the same one; the
 * vice-captain stands in only if there is one. Refused with the reason, so the Board can fix it.
 */
export const validateSeasonSquad: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
}) => {
  const squad: SquadFields = { ...(originalDoc as SquadFields | undefined), ...data }
  const players = ids(squad.players)
  const captain = relationId(squad.captain)
  const viceCaptain = relationId(squad.viceCaptain)

  if (captain !== null && !players.includes(captain)) {
    throw new APIError('The captain must be a player of this squad.', BAD_REQUEST)
  }
  if (viceCaptain !== null && !players.includes(viceCaptain)) {
    throw new APIError('The vice-captain must be a player of this squad.', BAD_REQUEST)
  }
  if (captain !== null && captain === viceCaptain) {
    throw new APIError('The captain and the vice-captain must be different players.', BAD_REQUEST)
  }

  const competitionId = relationId(squad.competition)
  if (competitionId !== null && players.length > 0) {
    const ownId = (originalDoc as { id?: number | string } | undefined)?.id
    const { format, others } = await otherSquadsOfFormat(req, competitionId, ownId)
    const taken = new Set(others.flatMap((other) => ids(other.players)))
    const clashes = players.filter((id) => taken.has(id))
    if (clashes.length > 0) {
      const names = await namesOf(req, clashes)
      throw new APIError(
        `Already in another ${FORMAT_NAMES[format]} squad this season: ${names}.`,
        BAD_REQUEST,
      )
    }
  }

  return {
    ...data,
    isViceCaptainStandingIn: viceCaptain !== null && squad.isViceCaptainStandingIn === true,
  }
}
