import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import {
  adminsAnyCaptainOrOwnPlayer,
  adminsOrAnyCaptain,
  adminsOrOwnPlayer,
  adminsOrSquadCaptain,
  createForAnyCaptain,
  createForOwnPlayer,
  createForSquadCaptain,
  reasonReaders,
  seasonSquadReaders,
  squadSelectionReaders,
} from './members-app'
import type { SessionUser } from './roles'

const ADMIN: SessionUser = { id: 1, role: 'admin' }
/** A captain of a team: the path that retires once the app uses season squads. */
const TEAM_CAPTAIN: SessionUser = { id: 2, role: 'captain', player: 20, captainOf: 7 }
/** The captain of the Regionalliga T20 squad (competition 3), a player by role. */
const SQUAD_CAPTAIN: SessionUser = { id: 5, role: 'player', player: 40 }
/** The captain of another squad (competition 4). */
const OTHER_CAPTAIN: SessionUser = { id: 6, role: 'player', player: 41 }
const PLAYER: SessionUser = { id: 3, role: 'player', player: 30 }
const UNLINKED: SessionUser = { id: 4, role: 'player' }

/** Which competitions each player leads, as the season squads say. */
const LEADS: Record<string, number[]> = { '40': [3], '41': [4] }
/** Fixture 60 is a match of competition 3, fixture 61 of competition 4. */
const FIXTURE_COMPETITION: Record<string, number> = { '60': 3, '61': 4 }

type Where = { or: [{ captain: { equals: number } }] }

function request(user: SessionUser | null) {
  return {
    user,
    context: {},
    payload: {
      find: vi.fn(({ where }: { where: Where }) => {
        const playerId = String(where.or[0].captain.equals)
        return Promise.resolve({
          docs: (LEADS[playerId] ?? []).map((competition) => ({ competition })),
        })
      }),
      findByID: vi.fn(({ id }: { id: number }) =>
        Promise.resolve({ competition: FIXTURE_COMPETITION[String(id)] }),
      ),
    },
  } as unknown as PayloadRequest
}

function call(access: (args: never) => unknown, user: SessionUser | null, extra: object = {}) {
  return access({ req: request(user), ...extra } as never)
}

describe('adminsOrOwnPlayer', () => {
  it("gives admins everything and members their own player's documents", () => {
    expect(call(adminsOrOwnPlayer, ADMIN)).toBe(true)
    expect(call(adminsOrOwnPlayer, PLAYER)).toEqual({ player: { equals: 30 } })
    expect(call(adminsOrOwnPlayer, UNLINKED)).toBe(false)
    expect(call(adminsOrOwnPlayer, null)).toBe(false)
  })
})

describe('adminsOrSquadCaptain', () => {
  it("gives a squad's captain that squad's match records, and the Board all", async () => {
    await expect(call(adminsOrSquadCaptain, SQUAD_CAPTAIN)).resolves.toEqual({
      competition: { in: [3] },
    })
    await expect(call(adminsOrSquadCaptain, ADMIN)).resolves.toBe(true)
  })

  it("keeps a team's captain on their team until the field retires, and nobody else", async () => {
    await expect(call(adminsOrSquadCaptain, TEAM_CAPTAIN)).resolves.toEqual({
      team: { equals: 7 },
    })
    await expect(call(adminsOrSquadCaptain, PLAYER)).resolves.toBe(false)
    await expect(call(adminsOrSquadCaptain, UNLINKED)).resolves.toBe(false)
  })
})

describe('adminsOrAnyCaptain', () => {
  it("gives every captain the club's practices, whichever squad they lead", async () => {
    await expect(call(adminsOrAnyCaptain, SQUAD_CAPTAIN)).resolves.toBe(true)
    await expect(call(adminsOrAnyCaptain, OTHER_CAPTAIN)).resolves.toBe(true)
    await expect(call(adminsOrAnyCaptain, ADMIN)).resolves.toBe(true)
  })

  it("keeps a team's captain on their team's practices, and a player off them", async () => {
    await expect(call(adminsOrAnyCaptain, TEAM_CAPTAIN)).resolves.toEqual({ team: { equals: 7 } })
    await expect(call(adminsOrAnyCaptain, PLAYER)).resolves.toBe(false)
  })
})

describe('adminsAnyCaptainOrOwnPlayer', () => {
  it('gives any captain all practice records, and a member their own', async () => {
    await expect(call(adminsAnyCaptainOrOwnPlayer, SQUAD_CAPTAIN)).resolves.toBe(true)
    await expect(call(adminsAnyCaptainOrOwnPlayer, PLAYER)).resolves.toEqual({
      player: { equals: 30 },
    })
    await expect(call(adminsAnyCaptainOrOwnPlayer, TEAM_CAPTAIN)).resolves.toEqual({
      or: [{ team: { equals: 7 } }, { player: { equals: 20 } }],
    })
    await expect(call(adminsAnyCaptainOrOwnPlayer, UNLINKED)).resolves.toBe(false)
  })
})

describe('createForOwnPlayer', () => {
  it('lets a member answer only for their own player', () => {
    expect(call(createForOwnPlayer, PLAYER, { data: { player: 30 } })).toBe(true)
    expect(call(createForOwnPlayer, PLAYER, { data: { player: 31 } })).toBe(false)
    expect(call(createForOwnPlayer, UNLINKED, { data: { player: 30 } })).toBe(false)
    expect(call(createForOwnPlayer, PLAYER, {})).toBe(false)
    expect(call(createForOwnPlayer, ADMIN, { data: { player: 31 } })).toBe(true)
  })
})

describe('createForAnyCaptain', () => {
  it('lets any captain record practice attendance, and a team captain their team only', async () => {
    await expect(call(createForAnyCaptain, SQUAD_CAPTAIN, { data: {} })).resolves.toBe(true)
    await expect(
      call(createForAnyCaptain, TEAM_CAPTAIN, { data: { team: { id: 7 } } }),
    ).resolves.toBe(true)
    await expect(call(createForAnyCaptain, TEAM_CAPTAIN, { data: { team: 8 } })).resolves.toBe(
      false,
    )
    await expect(call(createForAnyCaptain, PLAYER, { data: { team: 7 } })).resolves.toBe(false)
    await expect(call(createForAnyCaptain, ADMIN, {})).resolves.toBe(true)
  })
})

describe('createForSquadCaptain', () => {
  it("lets a captain create records only for their own squad's matches", async () => {
    await expect(
      call(createForSquadCaptain, SQUAD_CAPTAIN, { data: { fixture: 60 } }),
    ).resolves.toBe(true)
    await expect(
      call(createForSquadCaptain, SQUAD_CAPTAIN, { data: { fixture: 61 } }),
    ).resolves.toBe(false)
    await expect(call(createForSquadCaptain, SQUAD_CAPTAIN, { data: {} })).resolves.toBe(false)
  })

  it("keeps a team's captain on their team, the Board everywhere, a player nowhere", async () => {
    await expect(call(createForSquadCaptain, TEAM_CAPTAIN, { data: { team: 7 } })).resolves.toBe(
      true,
    )
    await expect(call(createForSquadCaptain, ADMIN, { data: { fixture: 61 } })).resolves.toBe(true)
    await expect(call(createForSquadCaptain, PLAYER, { data: { fixture: 60 } })).resolves.toBe(
      false,
    )
  })
})

describe('squadSelectionReaders', () => {
  const draft = { status: 'submitted', team: 7, competition: 3 }
  const announced = { status: 'approved', team: 7, competition: 3 }

  it("shows a draft selection to its squad's captain and the Board only", async () => {
    await expect(call(squadSelectionReaders, SQUAD_CAPTAIN, { doc: draft })).resolves.toBe(true)
    await expect(call(squadSelectionReaders, ADMIN, { doc: draft })).resolves.toBe(true)
    await expect(call(squadSelectionReaders, OTHER_CAPTAIN, { doc: draft })).resolves.toBe(false)
    await expect(call(squadSelectionReaders, PLAYER, { doc: draft })).resolves.toBe(false)
    await expect(call(squadSelectionReaders, PLAYER, { doc: undefined })).resolves.toBe(false)
  })

  it("keeps a team's captain on their team's drafts until the field retires", async () => {
    await expect(call(squadSelectionReaders, TEAM_CAPTAIN, { doc: draft })).resolves.toBe(true)
    await expect(
      call(squadSelectionReaders, { ...TEAM_CAPTAIN, captainOf: 8 }, { doc: draft }),
    ).resolves.toBe(false)
  })

  it('announces an approved selection to every member', async () => {
    await expect(call(squadSelectionReaders, PLAYER, { doc: announced })).resolves.toBe(true)
    await expect(call(squadSelectionReaders, null, { doc: announced })).resolves.toBe(false)
  })
})

describe('reasonReaders', () => {
  const matchAnswer = { player: 30, fixture: 60, competition: 3 }
  const practiceAnswer = { player: 30, practice: 9 }

  it("lets the member, the match's squad captain and admins read a reason", async () => {
    await expect(call(reasonReaders, PLAYER, { doc: matchAnswer })).resolves.toBe(true)
    await expect(call(reasonReaders, SQUAD_CAPTAIN, { doc: matchAnswer })).resolves.toBe(true)
    await expect(call(reasonReaders, ADMIN, { doc: matchAnswer })).resolves.toBe(true)
  })

  it('hides a match reason from other captains and members', async () => {
    await expect(call(reasonReaders, OTHER_CAPTAIN, { doc: matchAnswer })).resolves.toBe(false)
    await expect(
      call(reasonReaders, { ...PLAYER, player: 31 }, { doc: matchAnswer }),
    ).resolves.toBe(false)
    await expect(call(reasonReaders, UNLINKED, { doc: undefined })).resolves.toBe(false)
  })

  it("shows a practice reason to every captain: practices are the club's", async () => {
    await expect(call(reasonReaders, OTHER_CAPTAIN, { doc: practiceAnswer })).resolves.toBe(true)
    await expect(
      call(reasonReaders, { ...PLAYER, player: 31 }, { doc: practiceAnswer }),
    ).resolves.toBe(false)
  })

  it("keeps a team's captain on their team's reasons until the field retires", async () => {
    await expect(call(reasonReaders, TEAM_CAPTAIN, { doc: { player: 30, team: 7 } })).resolves.toBe(
      true,
    )
  })
})

describe('seasonSquadReaders', () => {
  it('shows every squad to the Board and captains, and a member only their own', async () => {
    await expect(call(seasonSquadReaders, ADMIN)).resolves.toBe(true)
    await expect(call(seasonSquadReaders, SQUAD_CAPTAIN)).resolves.toBe(true)
    await expect(call(seasonSquadReaders, PLAYER)).resolves.toEqual({ players: { in: [30] } })
    await expect(call(seasonSquadReaders, UNLINKED)).resolves.toBe(false)
  })
})
