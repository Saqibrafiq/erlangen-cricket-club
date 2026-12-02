import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { validateSeasonSquad } from './validate-season-squad'

/** Season 2027: Bundesliga 50 (competition 1) already has players 11 and 12. */
const OTHER_SQUADS = [{ id: 90, competition: 1, players: [11, { id: 12 }] }]
const NAMES: Record<string, string> = { '11': 'Mohammad Yasub', '12': 'Sunny Kumar' }

function request(others: object[] = OTHER_SQUADS) {
  const find = vi.fn(({ collection, where }: { collection: string; where: unknown }) => {
    if (collection === 'competitions') return Promise.resolve({ docs: [{ id: 1 }, { id: 2 }] })
    if (collection === 'season-squads') return Promise.resolve({ docs: others })
    const ids = (where as { id: { in: number[] } }).id.in
    return Promise.resolve({ docs: ids.map((id) => ({ name: NAMES[String(id)] })) })
  })
  const findByID = vi.fn(() => Promise.resolve({ season: '2027' }))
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

  it('refuses a player already in another squad of the season, by name', async () => {
    await expect(run({ competition: 2, players: [11, 12, 20] })).rejects.toThrow(
      'Already in another squad this season: Mohammad Yasub, Sunny Kumar.',
    )
  })

  it('compares with the other squads only, also when a squad is changed', async () => {
    const { req, find } = request([])
    await expect(
      run({ players: [11, 20] }, { id: 7, competition: 2, players: [11], captain: 11 }, req),
    ).resolves.toMatchObject({ isViceCaptainStandingIn: false })

    const squadsQuery = find.mock.calls.find(([args]) => args.collection === 'season-squads')
    expect(squadsQuery?.[0].where).toEqual({
      and: [{ competition: { in: [1, 2] } }, { id: { not_equals: 7 } }],
    })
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
