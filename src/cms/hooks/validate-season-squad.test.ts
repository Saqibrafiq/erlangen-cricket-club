import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { getCompetitionFormat, validateSeasonSquad } from './validate-season-squad'

/**
 * Season 2027: two 50-over competitions (1 Bundesliga, 2 Regionalliga) and two T20 ones
 * (3 Verbandsliga, 4 T20 Regionalliga). The Bundesliga squad already has players 11 and 12.
 */
const COMPETITIONS = [
  { id: 1, maxOvers: 50 },
  { id: 2, maxOvers: 50 },
  { id: 3, maxOvers: 20 },
  { id: 4, maxOvers: 20 },
]
const OTHER_SQUADS = [{ id: 90, competition: 1, players: [11, { id: 12 }] }]
const NAMES: Record<string, string> = { '11': 'Mohammad Yasub', '12': 'Sunny Kumar' }

type SquadsWhere = { and: [{ competition: { in: number[] } }, ...unknown[]] }

type OtherSquad = { id: number; competition: number; players: unknown[] }

function request(others: OtherSquad[] = OTHER_SQUADS) {
  const find = vi.fn(({ collection, where }: { collection: string; where: unknown }) => {
    if (collection === 'competitions') return Promise.resolve({ docs: COMPETITIONS })
    if (collection === 'season-squads') {
      const [{ competition }] = (where as SquadsWhere).and
      return Promise.resolve({
        docs: others.filter((other) => competition.in.includes(other.competition)),
      })
    }
    const ids = (where as { id: { in: number[] } }).id.in
    return Promise.resolve({ docs: ids.map((id) => ({ name: NAMES[String(id)] })) })
  })
  const findByID = vi.fn(({ id }: { id: number }) =>
    Promise.resolve({ season: '2027', ...COMPETITIONS.find((doc) => doc.id === id) }),
  )
  return { req: { payload: { find, findByID } } as unknown as PayloadRequest, find }
}

function run(data: object, originalDoc?: object, req = request().req): Promise<unknown> {
  return validateSeasonSquad({
    data,
    originalDoc,
    req,
    operation: 'create',
  } as never) as Promise<unknown>
}

describe('validateSeasonSquad', () => {
  it('accepts a squad with its captain and vice-captain among its players', async () => {
    await expect(
      run({ competition: 2, players: [20, 21, 22], captain: 20, viceCaptain: 21 }),
    ).resolves.toEqual({
      competition: 2,
      players: [20, 21, 22],
      captain: 20,
      viceCaptain: 21,
      isViceCaptainStandingIn: false,
    })
  })

  it('refuses a captain or vice-captain who is not in the squad, or the same player twice', async () => {
    await expect(run({ competition: 2, players: [20], captain: 25 })).rejects.toThrow(
      'The captain must be a player of this squad.',
    )
    await expect(run({ competition: 2, players: [20], viceCaptain: 25 })).rejects.toThrow(
      'The vice-captain must be a player of this squad.',
    )
    await expect(
      run({ competition: 2, players: [20], captain: 20, viceCaptain: 20 }),
    ).rejects.toThrow('must be different players')
  })

  it('refuses a captain for a squad that has no players yet', async () => {
    await expect(run({ competition: 2, captain: 20 })).rejects.toThrow(
      'The captain must be a player of this squad.',
    )
  })

  it('refuses a player already in another squad of the same format this season, by name', async () => {
    await expect(run({ competition: 2, players: [11, 12, 20] })).rejects.toThrow(
      'Already in another 50-over squad this season: Mohammad Yasub, Sunny Kumar.',
    )
    const t20 = request([{ id: 91, competition: 3, players: [11] }]).req
    await expect(run({ competition: 4, players: [11] }, undefined, t20)).rejects.toThrow(
      'Already in another T20 squad this season: Mohammad Yasub.',
    )
  })

  it('lets a player be in one 50-over and one T20 squad of the season', async () => {
    await expect(run({ competition: 3, players: [11, 12, 20] })).resolves.toMatchObject({
      players: [11, 12, 20],
    })
  })

  it('compares with the other squads of the format only, also when a squad is changed', async () => {
    const { req, find } = request([])
    await expect(
      run({ players: [11, 20] }, { id: 7, competition: 2, players: [11], captain: 11 }, req),
    ).resolves.toMatchObject({ isViceCaptainStandingIn: false })

    const squadsQuery = find.mock.calls.find(([args]) => args.collection === 'season-squads')
    expect(squadsQuery?.[0].where).toEqual({
      and: [{ competition: { in: [1, 2] } }, { id: { not_equals: 7 } }],
    })
  })

  it('counts up to 20 overs an innings as T20, more as 50-over', () => {
    expect(getCompetitionFormat(10)).toBe('t20')
    expect(getCompetitionFormat(20)).toBe('t20')
    expect(getCompetitionFormat(40)).toBe('one-day')
    expect(getCompetitionFormat(50)).toBe('one-day')
  })

  it('lets the vice-captain stand in only when there is one', async () => {
    await expect(
      run({ competition: 2, players: [20, 21], viceCaptain: 21, isViceCaptainStandingIn: true }),
    ).resolves.toMatchObject({ isViceCaptainStandingIn: true })
    await expect(
      run({ competition: 2, players: [20], isViceCaptainStandingIn: true }),
    ).resolves.toMatchObject({ isViceCaptainStandingIn: false })
  })

  it('checks nothing against the season for an empty squad or one without a competition', async () => {
    const { req, find } = request()
    await run({ competition: 2, players: [] }, undefined, req)
    await run({ players: [20] }, undefined, req)
    expect(find).not.toHaveBeenCalled()
  })
})
