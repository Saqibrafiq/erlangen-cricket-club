import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "season_squads" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"competition_id" integer NOT NULL,
  	"captain_id" integer,
  	"vice_captain_id" integer,
  	"is_vice_captain_standing_in" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "season_squads_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"players_id" integer
  );
  
  ALTER TABLE "practice_sessions" ALTER COLUMN "team_id" DROP NOT NULL;
  ALTER TABLE "attendance" ALTER COLUMN "team_id" DROP NOT NULL;
  ALTER TABLE "attendance_corrections" ALTER COLUMN "team_id" DROP NOT NULL;
  ALTER TABLE "availability_responses" ADD COLUMN "competition_id" integer;
  ALTER TABLE "match_sheets" ADD COLUMN "competition_id" integer;
  ALTER TABLE "squads" ADD COLUMN "competition_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "season_squads_id" integer;
  ALTER TABLE "season_squads" ADD CONSTRAINT "season_squads_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "season_squads" ADD CONSTRAINT "season_squads_captain_id_players_id_fk" FOREIGN KEY ("captain_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "season_squads" ADD CONSTRAINT "season_squads_vice_captain_id_players_id_fk" FOREIGN KEY ("vice_captain_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "season_squads_rels" ADD CONSTRAINT "season_squads_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."season_squads"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "season_squads_rels" ADD CONSTRAINT "season_squads_rels_players_fk" FOREIGN KEY ("players_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "season_squads_competition_idx" ON "season_squads" USING btree ("competition_id");
  CREATE INDEX "season_squads_captain_idx" ON "season_squads" USING btree ("captain_id");
  CREATE INDEX "season_squads_vice_captain_idx" ON "season_squads" USING btree ("vice_captain_id");
  CREATE INDEX "season_squads_updated_at_idx" ON "season_squads" USING btree ("updated_at");
  CREATE INDEX "season_squads_created_at_idx" ON "season_squads" USING btree ("created_at");
  CREATE INDEX "season_squads_rels_order_idx" ON "season_squads_rels" USING btree ("order");
  CREATE INDEX "season_squads_rels_parent_idx" ON "season_squads_rels" USING btree ("parent_id");
  CREATE INDEX "season_squads_rels_path_idx" ON "season_squads_rels" USING btree ("path");
  CREATE INDEX "season_squads_rels_players_id_idx" ON "season_squads_rels" USING btree ("players_id");
  ALTER TABLE "availability_responses" ADD CONSTRAINT "availability_responses_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "match_sheets" ADD CONSTRAINT "match_sheets_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "squads" ADD CONSTRAINT "squads_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_season_squads_fk" FOREIGN KEY ("season_squads_id") REFERENCES "public"."season_squads"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "availability_responses_competition_idx" ON "availability_responses" USING btree ("competition_id");
  CREATE INDEX "match_sheets_competition_idx" ON "match_sheets" USING btree ("competition_id");
  CREATE INDEX "squads_competition_idx" ON "squads" USING btree ("competition_id");
  CREATE INDEX "payload_locked_documents_rels_season_squads_id_idx" ON "payload_locked_documents_rels" USING btree ("season_squads_id");`)

  // Match records made before this field take the competition of their fixture (app ADR-0008).
  await db.execute(sql`
   UPDATE "squads" SET "competition_id" = "fixtures"."competition_id"
     FROM "fixtures" WHERE "squads"."fixture_id" = "fixtures"."id";
   UPDATE "availability_responses" SET "competition_id" = "fixtures"."competition_id"
     FROM "fixtures" WHERE "availability_responses"."fixture_id" = "fixtures"."id";
   UPDATE "match_sheets" SET "competition_id" = "fixtures"."competition_id"
     FROM "fixtures" WHERE "match_sheets"."fixture_id" = "fixtures"."id";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "season_squads" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "season_squads_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "season_squads" CASCADE;
  DROP TABLE "season_squads_rels" CASCADE;
  ALTER TABLE "availability_responses" DROP CONSTRAINT "availability_responses_competition_id_competitions_id_fk";
  
  ALTER TABLE "match_sheets" DROP CONSTRAINT "match_sheets_competition_id_competitions_id_fk";
  
  ALTER TABLE "squads" DROP CONSTRAINT "squads_competition_id_competitions_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_season_squads_fk";
  
  DROP INDEX "availability_responses_competition_idx";
  DROP INDEX "match_sheets_competition_idx";
  DROP INDEX "squads_competition_idx";
  DROP INDEX "payload_locked_documents_rels_season_squads_id_idx";
  ALTER TABLE "practice_sessions" ALTER COLUMN "team_id" SET NOT NULL;
  ALTER TABLE "attendance" ALTER COLUMN "team_id" SET NOT NULL;
  ALTER TABLE "attendance_corrections" ALTER COLUMN "team_id" SET NOT NULL;
  ALTER TABLE "availability_responses" DROP COLUMN "competition_id";
  ALTER TABLE "match_sheets" DROP COLUMN "competition_id";
  ALTER TABLE "squads" DROP COLUMN "competition_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "season_squads_id";`)
}
