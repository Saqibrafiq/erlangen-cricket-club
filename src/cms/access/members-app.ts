import type { Access, FieldAccess, PayloadRequest, Where } from 'payload'

import { getCaptainedCompetitionIds, getCaptainedTeamIds, isSquadCaptain } from './captaincy'
import { getCaptainTeamId, getOwnPlayerId, isAdmin, relationId } from './roles'

/**
 * Access rules for the members' app collections (ADR-0024; season squads: app ADR-0008). They hold
 * in the database itself, not only in the app: a player writes their own answers, a captain their
 * own squad's match records and their team's weekly practice, the Board everything.
 *
 * Until the app has moved to season squads, a captain of a team (`captainOf`) keeps their team's
 * records too; that path retires with the field.
 */

type Doc = {
  player?: unknown
  team?: unknown
  competition?: unknown
  practice?: unknown
  status?: unknown
}

/** A where clause matching documents of the captain's team (the team-based path), or `false`. */
function ownTeam(user: Parameters<typeof getCaptainTeamId>[0]): Where | false {
  const teamId = getCaptainTeamId(user)
  return teamId === null ? false : { team: { equals: teamId } }
}

/** A where clause matching the member's own documents, or `false` without a linked player. */
function ownPlayer(user: Parameters<typeof getOwnPlayerId>[0]): Where | false {
  const playerId = getOwnPlayerId(user)
  return playerId === null ? false : { player: { equals: playerId } }
}

/** A where clause matching practice records of the teams whose squads the member leads. */
async function ownTeams(req: PayloadRequest): Promise<Where | false> {
  const ids = await getCaptainedTeamIds(req)
  return ids.length === 0 ? false : { team: { in: ids } }
}

/** A where clause matching match records of the squads the member leads, or `false`. */
async function ownSquads(req: PayloadRequest): Promise<Where | false> {
  const ids = await getCaptainedCompetitionIds(req)
  return ids.length === 0 ? false : { competition: { in: ids } }
}

function anyOf(conditions: readonly (Where | false)[]): Where | false {
  const wheres = conditions.filter((condition): condition is Where => condition !== false)
  const [only, ...others] = wheres
  if (!only) return false
  return others.length === 0 ? only : { or: wheres }
}

/** Admins: all; a member: documents of their own player (e.g. their own answers). */
export const adminsOrOwnPlayer: Access = ({ req }) => {
  if (isAdmin(req.user)) return true
  return ownPlayer(req.user)
}

/** Admins: all; a captain: the match records of the squad they lead (e.g. its match squads). */
export const adminsOrSquadCaptain: Access = async ({ req }) => {
  if (isAdmin(req.user)) return true
  return anyOf([ownTeam(req.user), await ownSquads(req)])
}

/**
 * Admins: all; a captain: the practice records of their team (app ADR-0008, amended): each team's
 * weekly practice is run and checked in by the captains of its squads.
 */
export const adminsOrTeamCaptain: Access = async ({ req }) => {
  if (isAdmin(req.user)) return true
  return anyOf([ownTeam(req.user), await ownTeams(req)])
}

/**
 * Admins and any captain: all; a member: their own (e.g. their practice attendance). Any practice
 * counts for every member (R-2), so a captain reads all attendance to judge eligibility.
 */
export const adminsAnyCaptainOrOwnPlayer: Access = async ({ req }) => {
  if (isAdmin(req.user) || (await isSquadCaptain(req))) return true
  return anyOf([ownTeam(req.user), ownPlayer(req.user)])
}

/** Creating: admins, or a member for their own player only (the player comes from the data). */
export const createForOwnPlayer: Access = ({ req, data }) => {
  if (isAdmin(req.user)) return true
  const playerId = getOwnPlayerId(req.user)
  return (
    playerId !== null && relationId((data as { player?: unknown } | undefined)?.player) === playerId
  )
}

/**
 * Creating a practice record (attendance): admins, or a captain of the practice's team. The team
 * comes from the practice, never from the request.
 */
export const createForTeamCaptain: Access = async ({ req, data }) => {
  if (isAdmin(req.user)) return true
  const practiceId = relationId((data as Doc | undefined)?.practice)
  if (practiceId === null) return false
  const practice = await req.payload.findByID({
    collection: 'practice-sessions',
    id: practiceId,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const teamId = relationId(practice.team)
  if (teamId === null) return false
  return teamId === getCaptainTeamId(req.user) || (await getCaptainedTeamIds(req)).includes(teamId)
}

/**
 * Creating a match record (a signed sheet): admins, or the captain of the fixture's squad. The
 * competition comes from the fixture, never from the request.
 */
export const createForSquadCaptain: Access = async ({ req, data }) => {
  if (isAdmin(req.user)) return true
  const record = data as (Doc & { fixture?: unknown }) | undefined
  const teamId = getCaptainTeamId(req.user)
  if (teamId !== null && relationId(record?.team) === teamId) return true
  const fixtureId = relationId(record?.fixture)
  if (fixtureId === null) return false
  const fixture = await req.payload.findByID({
    collection: 'fixtures',
    id: fixtureId,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const competitionId = relationId(fixture.competition)
  return competitionId !== null && (await getCaptainedCompetitionIds(req)).includes(competitionId)
}

/** Whether the member leads the squad or team a match record belongs to. */
async function leads(req: PayloadRequest, record: Doc | undefined): Promise<boolean> {
  const teamId = getCaptainTeamId(req.user)
  if (teamId !== null && relationId(record?.team) === teamId) return true
  const competitionId = relationId(record?.competition)
  return competitionId !== null && (await getCaptainedCompetitionIds(req)).includes(competitionId)
}

/**
 * A squad's selection (picks, exceptions, no-shows, the Board's note): announced to everyone once
 * approved; before that only its captain and the Board see it. Its status and deadline are open to
 * all members, so players see an extended deadline on their cards.
 */
export const squadSelectionReaders: FieldAccess = async ({ req, doc }) => {
  if (isAdmin(req.user)) return true
  const squad = doc as Doc | undefined
  if (squad?.status === 'approved') return Boolean(req.user)
  return leads(req, squad)
}

/**
 * A reason for not going: only the member, the captain of the match's squad (for a practice, the
 * captains of its team) and admins read it (arc42 §8.3). Who is going is open to all members
 * (motion 2026/06); why someone is not, is not.
 */
export const reasonReaders: FieldAccess = async ({ req, doc }) => {
  if (isAdmin(req.user)) return true
  const record = doc as Doc | undefined
  const playerId = getOwnPlayerId(req.user)
  if (playerId !== null && relationId(record?.player) === playerId) return true
  const teamId = relationId(record?.team)
  if (relationId(record?.practice) !== null && teamId !== null) {
    if ((await getCaptainedTeamIds(req)).includes(teamId)) return true
  }
  return leads(req, record)
}

/** Season squads: the Board and every captain see all four; a member sees the squad they are in. */
export const seasonSquadReaders: Access = async ({ req }) => {
  if (isAdmin(req.user) || (await isSquadCaptain(req))) return true
  const playerId = getOwnPlayerId(req.user)
  return playerId === null ? false : { players: { in: [playerId] } }
}
