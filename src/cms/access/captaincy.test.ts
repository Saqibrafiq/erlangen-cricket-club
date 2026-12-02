import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { getCaptainedCompetitionIds, isSquadCaptain } from './captaincy'

function request(user: object | null, docs: object[] = []) {
  const find = vi.fn(() => Promise.resolve({ docs }))
  return { req: { user, context: {}, payload: { find } } as unknown as PayloadRequest, find }
}

describe('getCaptainedCompetitionIds', () => {
  it('finds the squads a member captains, or vice-captains while standing in', async () => {
    const { req, find } = request({ id: 5, player: 40 }, [
      { competition: 3 },
      { competition: { id: 4 } },
    ])

    await expect(getCaptainedCompetitionIds(req)).resolves.toEqual([3, 4])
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

  it('looks up once per request', async () => {
    const { req, find } = request({ id: 5, player: 40 }, [{ competition: 3 }])

    await getCaptainedCompetitionIds(req)
    await getCaptainedCompetitionIds(req)
    expect(find).toHaveBeenCalledOnce()
  })

  it('leads nothing without a linked player, or without a session', async () => {
    const unlinked = request({ id: 4 })
    await expect(getCaptainedCompetitionIds(unlinked.req)).resolves.toEqual([])
    expect(unlinked.find).not.toHaveBeenCalled()

    await expect(isSquadCaptain(request(null).req)).resolves.toBe(false)
  })

  it('skips a squad without a competition, and knows a captain from a player', async () => {
    await expect(
      isSquadCaptain(request({ id: 5, player: 40 }, [{ competition: null }]).req),
    ).resolves.toBe(false)
    await expect(
      isSquadCaptain(request({ id: 5, player: 40 }, [{ competition: 3 }]).req),
    ).resolves.toBe(true)
  })
})
