import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import {
  getCaptaincy,
  getCaptainedCompetitionIds,
  getCaptainedTeamIds,
  isSquadCaptain,
} from './captaincy'

function request(user: object | null, docs: object[] = []) {
  const find = vi.fn(() => Promise.resolve({ docs }))
  return { req: { user, context: {}, payload: { find } } as unknown as PayloadRequest, find }
}

describe('getCaptaincy', () => {
  it('finds the squads a member captains, or vice-captains while standing in', async () => {
    const { req, find } = request({ id: 5, player: 40 }, [
      { competition: 3, team: 1 },
      { competition: { id: 4 }, team: { id: 14 } },
    ])

    await expect(getCaptaincy(req)).resolves.toEqual({ competitionIds: [3, 4], teamIds: [1, 14] })
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'season-squads',
        overrideAccess: true,
        where: {
          or: [
            { captain: { equals: 40 } },
            {
              and: [{ viceCaptain: { equals: 40 } }, { isViceCaptainStandingIn: { equals: true } }],
            },
          ],
        },
      }),
    )
  })

  it("names a team once when the member leads two of its squads (ECC I's 50 and T20)", async () => {
    const { req } = request({ id: 5, player: 40 }, [
      { competition: 1, team: 1 },
      { competition: 2, team: 1 },
    ])

    await expect(getCaptainedTeamIds(req)).resolves.toEqual([1])
    await expect(getCaptainedCompetitionIds(req)).resolves.toEqual([1, 2])
  })

  it('looks up once per request', async () => {
    const { req, find } = request({ id: 5, player: 40 }, [{ competition: 3, team: 1 }])

    await getCaptainedCompetitionIds(req)
    await getCaptainedTeamIds(req)
    expect(find).toHaveBeenCalledOnce()
  })

  it('leads nothing without a linked player, or without a session', async () => {
    const unlinked = request({ id: 4 })
    await expect(getCaptaincy(unlinked.req)).resolves.toEqual({ competitionIds: [], teamIds: [] })
    expect(unlinked.find).not.toHaveBeenCalled()

    await expect(isSquadCaptain(request(null).req)).resolves.toBe(false)
  })

  it('skips a squad without a competition or team, and knows a captain from a player', async () => {
    const empty = request({ id: 5, player: 40 }, [{ competition: null, team: null }])
    await expect(isSquadCaptain(empty.req)).resolves.toBe(false)
    await expect(getCaptainedTeamIds(empty.req)).resolves.toEqual([])

    await expect(
      isSquadCaptain(request({ id: 5, player: 40 }, [{ competition: 3, team: 1 }]).req),
    ).resolves.toBe(true)
  })
})
