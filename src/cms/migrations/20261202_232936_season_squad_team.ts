import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "practice_sessions" ALTER COLUMN "team_id" SET NOT NULL;
  ALTER TABLE "season_squads" ADD COLUMN "team_id" integer;
  ALTER TABLE "season_squads" ADD CONSTRAINT "season_squads_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "season_squads_team_idx" ON "season_squads" USING btree ("team_id");`)

  // A squad made before this field takes the ECC team that plays most of its competition's fixtures.
  await db.execute(sql`
   UPDATE "season_squads" SET "team_id" = "club"."team_id"
     FROM (
       SELECT DISTINCT ON ("competition_id") "competition_id", "team_id"
       FROM (
         SELECT "fixtures"."competition_id",
           CASE WHEN "team1"."is_club_team" THEN "fixtures"."team1_id" ELSE "fixtures"."team2_id" END AS "team_id",
           count(*) AS "matches"
         FROM "fixtures"
         JOIN "teams" AS "team1" ON "team1"."id" = "fixtures"."team1_id"
         JOIN "teams" AS "team2" ON "team2"."id" = "fixtures"."team2_id"
         WHERE "team1"."is_club_team" OR "team2"."is_club_team"
         GROUP BY 1, 2
       ) AS "played"
       ORDER BY "competition_id", "matches" DESC
     ) AS "club"
     WHERE "season_squads"."competition_id" = "club"."competition_id";
   ALTER TABLE "season_squads" ALTER COLUMN "team_id" SET NOT NULL;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "season_squads" DROP CONSTRAINT "season_squads_team_id_teams_id_fk";
  
  DROP INDEX "season_squads_team_idx";
  ALTER TABLE "practice_sessions" ALTER COLUMN "team_id" DROP NOT NULL;
  ALTER TABLE "season_squads" DROP COLUMN "team_id";`)
}
