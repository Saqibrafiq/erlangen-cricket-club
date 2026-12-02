import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { pickClubTeamId, setEventTeam } from './set-event-team'

const ECC_I = { id: 7, isClubTeam: true }
const OPPONENT = { id: 9, isClubTeam: false }

function request(found: Record<string, unknown>) {
  const findByID = vi.fn(({ collection }: { collection: string }) =>
    Promise.resolve(found[collection]),
  )
  return { payload: { findByID } } as unknown as PayloadRequest
}

function run(
  data: Record<string, unknown>,
  req: PayloadRequest,
  originalDoc?: object,
): Promise<unknown> {
  return setEventTeam({ data, req, originalDoc, operation: 'create' } as never) as Promise<unknown>
}

describe('pickClubTeamId', () => {
  it("finds the club's team among a fixture's teams", () => {
    expect(pickClubTeamId([OPPONENT, ECC_I])).toBe(7)
  })

  it('returns null when neither team is ours or teams are not populated', () => {
    expect(pickClubTeamId([OPPONENT, { id: 10 }])).toBeNull()
    expect(pickClubTeamId([7, 9, null])).toBeNull()
  })
})

describe('setEventTeam', () => {
  it('takes the team and the competition from the fixture', async () => {
    const req = request({ fixtures: { team1: OPPONENT, team2: ECC_I, competition: { id: 3 } } })

    await expect(run({ fixture: 3, player: 30 }, req)).resolves.toEqual({
      fixture: 3,
      player: 30,
      team: 7,
      competition: 3,
    })
  })

  it("takes the team from the practice's team", async () => {
    const req = request({ 'practice-sessions': { team: 8 } })

    await expect(run({ practice: 5 }, req)).resolves.toMatchObject({ team: 8 })
  })

  it('keeps the event of the stored document on an update', async () => {
    const req = request({ 'practice-sessions': { team: { id: 8 } } })

    await expect(run({ attended: true }, req, { practice: 5 })).resolves.toMatchObject({
      team: 8,
    })
  })

  it('accepts a requested team that matches', async () => {
    const req = request({ 'practice-sessions': { team: 8 } })

    await expect(run({ practice: 5, team: 8 }, req)).resolves.toMatchObject({ team: 8 })
  })

  it('refuses a requested team that does not match the event', async () => {
    const req = request({ 'practice-sessions': { team: 8 } })

    await expect(run({ practice: 5, team: 7 }, req)).rejects.toThrow('does not match')
  })

  it('accepts a practice of the club, which has no team', async () => {
    const req = request({ 'practice-sessions': { team: null } })

    await expect(run({ practice: 5, player: 30 }, req)).resolves.toEqual({
      practice: 5,
      player: 30,
      team: null,
    })
    await expect(run({ practice: 5, team: 7 }, req)).rejects.toThrow('does not match')
  })

  it('refuses a match without an ECC team, and a record without an event', async () => {
    const req = request({ fixtures: { team1: OPPONENT, team2: { id: 10, isClubTeam: false } } })

    await expect(run({ fixture: 3 }, req)).rejects.toThrow('does not belong')
    await expect(run({}, req)).rejects.toThrow('needs a fixture or a practice')
  })

  it('refuses a requested team that does not match the match', async () => {
    const req = request({ fixtures: { team1: OPPONENT, team2: ECC_I, competition: 3 } })

    await expect(run({ fixture: 3, team: 8 }, req)).rejects.toThrow('does not match')
  })
})
