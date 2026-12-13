import type { CollectionConfig } from 'payload'

import { seasonSquadReaders } from '../access/members-app'
import { admins } from '../access/roles'
import { validateSeasonSquad } from '../hooks/validate-season-squad'

/**
 * A competition's squad for its season (app ADR-0008): the players the Board picks in March, with
 * one captain and one vice-captain. Captaincy in the members' app comes from here: the captain, or
 * the vice-captain while standing in, leads the squad's matches and its team's weekly practice.
 * A player is in one T20 and one 50-over squad of a season at most. Only the Board writes (in the
 * app); the Board and captains see every squad, a member theirs.
 */
export const seasonSquads: CollectionConfig = {
  slug: 'season-squads',
  labels: { singular: 'Season squad', plural: 'Season squads' },
  admin: {
    group: 'Members’ app',
    defaultColumns: ['competition', 'team', 'captain', 'viceCaptain', 'isViceCaptainStandingIn'],
  },
  access: {
    read: seasonSquadReaders,
    create: admins,
    update: admins,
    delete: admins,
  },
  hooks: { beforeChange: [validateSeasonSquad] },
  fields: [
    {
      name: 'competition',
      type: 'relationship',
      relationTo: 'competitions',
      required: true,
      unique: true,
      index: true,
      admin: { description: 'The competition (and with it the season) this squad plays.' },
    },
    {
      name: 'team',
      type: 'relationship',
      relationTo: 'teams',
      required: true,
      index: true,
      filterOptions: { isClubTeam: { equals: true } },
      admin: {
        description: 'ECC I or ECC II: its players practise, and its captain checks in, with them.',
      },
    },
    {
      name: 'players',
      type: 'relationship',
      relationTo: 'players',
      hasMany: true,
      admin: {
        description:
          'About 15 players; each player is in one T20 and one 50-over squad of a season at most.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'captain',
          type: 'relationship',
          relationTo: 'players',
          index: true,
          admin: { width: '50%', description: 'A player of this squad.' },
        },
        {
          name: 'viceCaptain',
          label: 'Vice-captain',
          type: 'relationship',
          relationTo: 'players',
          index: true,
          admin: { width: '50%', description: 'A player of this squad, not the captain.' },
        },
      ],
    },
    {
      name: 'isViceCaptainStandingIn',
      label: 'Vice-captain stands in',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description:
          'While on, the vice-captain has the captain’s tasks: check-in, squad selection, match day.',
      },
    },
  ],
}
