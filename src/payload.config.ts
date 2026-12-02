import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { cloudStoragePlugin } from '@payloadcms/plugin-cloud-storage'
import { vercelBlobStorage } from '@payloadcms/storage-vercel-blob'
import { buildConfig } from 'payload'
import sharp from 'sharp'

import { attendance } from './cms/collections/attendance'
import { attendanceCorrections } from './cms/collections/attendance-corrections'
import { matchSheets, spielerpassCards } from './cms/collections/private-uploads'
import { storedFiles } from './cms/collections/stored-files'
import { databaseStorage } from './cms/storage/database-storage'
import { availabilityResponses } from './cms/collections/availability-responses'
import { competitions } from './cms/collections/competitions'
import { documents } from './cms/collections/documents'
import { fixtures } from './cms/collections/fixtures'
import { grounds } from './cms/collections/grounds'
import { media } from './cms/collections/media'
import { contactMessages } from './cms/collections/contact-messages'
import { news } from './cms/collections/news'
import { notificationLog } from './cms/collections/notification-log'
import { players } from './cms/collections/players'
import { playerSeasons } from './cms/collections/player-seasons'
import { practiceSessions } from './cms/collections/practice-sessions'
import { pushSubscriptions } from './cms/collections/push-subscriptions'
import { seasonSquads } from './cms/collections/season-squads'
import { spielerpasses } from './cms/collections/spielerpasses'
import { sponsors } from './cms/collections/sponsors'
import { squads } from './cms/collections/squads'
import { teams } from './cms/collections/teams'
import { users } from './cms/collections/users'
import { contact } from './cms/globals/contact'
import { instagram } from './cms/globals/instagram'
import { journey } from './cms/globals/journey'
import { impressum, privacyPolicy } from './cms/globals/legal-pages'
import { membership } from './cms/globals/membership'
import { membersAppSettings } from './cms/globals/members-app-settings'
import { migrations } from './cms/migrations'
import { routing } from './i18n/routing'
import { parseServerEnv } from './shared/config/env'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const env = parseServerEnv(process.env)

export default buildConfig({
  admin: {
    user: users.slug,
    importMap: { baseDir: path.resolve(dirname) },
  },
  collections: [
    news,
    fixtures,
    grounds,
    teams,
    players,
    playerSeasons,
    competitions,
    media,
    documents,
    contactMessages,
    sponsors,
    users,
    // The members' app (ADR-0024).
    practiceSessions,
    availabilityResponses,
    attendance,
    attendanceCorrections,
    spielerpassCards,
    matchSheets,
    storedFiles,
    squads,
    seasonSquads,
    spielerpasses,
    pushSubscriptions,
    notificationLog,
  ],
  globals: [membership, contact, instagram, journey, impressum, privacyPolicy, membersAppSettings],
  editor: lexicalEditor(),
  // Content fields opt in with `localized: true`; untranslated German falls back to English.
  localization: {
    locales: [...routing.locales],
    defaultLocale: routing.defaultLocale,
    fallback: true,
  },
  graphQL: { disable: true },
  secret: env.PAYLOAD_SECRET,
  db: postgresAdapter({
    pool: { connectionString: env.DATABASE_URI },
    migrationDir: path.resolve(dirname, 'cms/migrations'),
    // Schema changes always go through migrations, locally too, so dev and production never drift.
    push: false,
    // Applied on startup in production (Vercel has no separate release step).
    prodMigrations: migrations,
  }),
  sharp,
  plugins: [
    // Personal images stay in the club's own database, never on a public URL (ADR-0025).
    cloudStoragePlugin({
      collections: {
        [spielerpassCards.slug]: { adapter: databaseStorage, disableLocalStorage: true },
        [matchSheets.slug]: { adapter: databaseStorage, disableLocalStorage: true },
      },
    }),
    // Disabled locally without a token, so uploads go to ./media in development.
    vercelBlobStorage({
      enabled: env.BLOB_READ_WRITE_TOKEN !== undefined,
      // Adds the plugin's columns even when disabled, so the schema (and every migration generated
      // locally) is the same with and without Blob storage.
      alwaysInsertFields: true,
      collections: { [media.slug]: true, [documents.slug]: true },
      token: env.BLOB_READ_WRITE_TOKEN,
    }),
  ],
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
