import { APIError, type CollectionBeforeChangeHook, type PayloadRequest } from 'payload'

import { relationId } from '../access/roles'

type TeamLike = { id?: unknown; isClubTeam?: boolean | null }

const BAD_REQUEST = 400
const FORBIDDEN = 403

/** The club's own team among a fixture's two teams (populated), or `null` if neither is ours. */
export function pickClubTeamId(teams: readonly unknown[]): number | string | null {
  const club = teams.find(
    (team): team is TeamLike =>
      typeof team === 'object' && team !== null && (team as TeamLike).isClubTeam === true,
  )
  return club ? relationId(club) : null
}

async function getFixtureEvent(req: PayloadRequest, id: number | string) {
  const fixture = await req.payload.findByID({ collection: 'fixtures', id, depth: 1, req })
  return {
    team: pickClubTeamId([fixture.team1, fixture.team2]),
    competition: relationId(fixture.competition),
  }
}

async function getPracticeTeam(req: PayloadRequest, id: number | string) {
  const practice = await req.payload.findByID({
    collection: 'practice-sessions',
    id,
    depth: 0,
    req,
  })
  return relationId(practice.team)
}

/**
 * The ECC team (and for a match, the competition) an answer, attendance record or squad belongs to,
 * derived from its fixture or practice, never taken from the request. A request that names another
 * team is refused, so a captain cannot record for a team they do not lead (ADR-0024). A match gives
 * the competition its season squad leads (app ADR-0008); a practice gives its team, whose captains
 * check it in.
 */
export const setEventTeam: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const stored = originalDoc as { fixture?: unknown; practice?: unknown } | undefined
  const fixtureId = relationId(data.fixture ?? stored?.fixture)
  const practiceId = relationId(data.practice ?? stored?.practice)
  const requested = relationId(data.team)

  if (fixtureId !== null) {
    const { team, competition } = await getFixtureEvent(req, fixtureId)
    if (team === null) {
      throw new APIError('The fixture does not belong to an ECC team.', BAD_REQUEST)
    }
    if (requested !== null && requested !== team) {
      throw new APIError('The team does not match the fixture or practice.', FORBIDDEN)
    }
    return { ...data, team, competition }
  }
  if (practiceId !== null) {
    const team = await getPracticeTeam(req, practiceId)
    if (requested !== null && requested !== team) {
      throw new APIError('The team does not match the fixture or practice.', FORBIDDEN)
    }
    return { ...data, team }
  }
  throw new APIError('The record needs a fixture or a practice.', BAD_REQUEST)
}
