import { MigrationInterface, QueryRunner } from 'typeorm';

export class Accounts1798014307938 implements MigrationInterface {
  name = 'Accounts1798014307938';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying NOT NULL, "passwordHash" character varying NOT NULL, "tokenVersion" integer NOT NULL DEFAULT '0', "failedPasswordAttempts" integer NOT NULL DEFAULT '0', "passwordLockedUntil" TIMESTAMP, "emailVerifiedAt" TIMESTAMP, CONSTRAINT "UQ_e12875dfb3b1d92d7d7c5377e22" UNIQUE ("email"), CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."email_code_purpose_enum" AS ENUM('VERIFY_EMAIL', 'RESET_PASSWORD')`,
    );
    await queryRunner.query(
      `CREATE TABLE "email_code" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "purpose" "public"."email_code_purpose_enum" NOT NULL, "codeHash" character varying NOT NULL, "expiresAt" TIMESTAMP NOT NULL, "sentAt" TIMESTAMP, "attempts" integer NOT NULL DEFAULT '0', "usedAt" TIMESTAMP, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_d2df8df5dfc4063f18fb7a576da" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_84c6584246693e4e3057a41bdb" ON "email_code" ("userId", "purpose", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE TABLE "auth_session" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "tokenHash" character varying NOT NULL, "previousHash" character varying, "rotatedAt" TIMESTAMP, "tokenVersion" integer NOT NULL, "createdAt" TIMESTAMP NOT NULL, "lastUsedAt" TIMESTAMP NOT NULL, "idleExpiresAt" TIMESTAMP NOT NULL, "absoluteExpiresAt" TIMESTAMP NOT NULL, "revokedAt" TIMESTAMP, CONSTRAINT "PK_19354ed146424a728c1112a8cbf" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_c072b729d71697f959bde66ade" ON "auth_session" ("userId") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_91b0ea197ef5e65be48c624aae" ON "auth_session" ("tokenHash") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_79479d08ea0f7a335991a846fa" ON "auth_session" ("previousHash") `,
    );
    await queryRunner.query(
      `ALTER TABLE "email_code" ADD CONSTRAINT "FK_9c81d346ea444b9ff7f38115dc6" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "auth_session" ADD CONSTRAINT "FK_c072b729d71697f959bde66ade0" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "auth_session" DROP CONSTRAINT "FK_c072b729d71697f959bde66ade0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "email_code" DROP CONSTRAINT "FK_9c81d346ea444b9ff7f38115dc6"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_79479d08ea0f7a335991a846fa"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_91b0ea197ef5e65be48c624aae"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_c072b729d71697f959bde66ade"`,
    );
    await queryRunner.query(`DROP TABLE "auth_session"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_84c6584246693e4e3057a41bdb"`,
    );
    await queryRunner.query(`DROP TABLE "email_code"`);
    await queryRunner.query(`DROP TYPE "public"."email_code_purpose_enum"`);
    await queryRunner.query(`DROP TABLE "user"`);
  }
}
