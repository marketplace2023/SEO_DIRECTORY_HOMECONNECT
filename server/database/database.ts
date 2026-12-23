import { PGlite, type Transaction } from "@electric-sql/pglite";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { tables, stateTables } from "./tables";
import { builtInCatalog } from "../../src/data/catalog";
import { cityLocation } from "../../src/domain/geography";
import { legacyCoverageNames, serviceCities, serviceCity } from "../../src/domain/service-cities";
import { normalize } from "../../src/domain/types";
import { stateSchema, hasValidRelations } from "../../src/domain/schema";
import type { DemoState } from "../../src/domain/types";
import type { AuthUser } from "../../src/auth/types";
export type StoredAccount = AuthUser & {
  delegatedAdmin?: boolean;
  registrationCounty?: string;
  registrationLanguage?: "es" | "en";
  registrationCity?: string;
  registrationZip?: string;
  namespace: string;
  salt: string;
  hash: string;
};
type Row = { id: string; parent_id: string; kind: string; data: any };
export class Database {
  readonly sql: PGlite;
  constructor(directory?: string) {
    this.sql = new PGlite(directory);
  }
  async initialize() {
    await this.sql.exec(
      readFileSync(
        new URL("./migrations/001_initial.sql", import.meta.url),
        "utf8",
      ),
    );
    await this.sql.exec(
      readFileSync(
        new URL("./migrations/002_ecosystem.sql", import.meta.url),
        "utf8",
      ),
    );
    for (const id of [
      "003_support_numbers",
      "004_support_handoff",
      "005_account_closure",
      "003_local_seo",
      "004_seo_management",
      "005_contractor_estimates",
      "006_contractor_team",
      "007_credential_reviews",
      "008_security_events",
      "009_auth_sessions",
      "010_contractor_service_areas",
      "011_service_city_catalog",
      "006_ai_assistant",
    ]) {
      const migration = await this.sql.query(
        "SELECT id FROM schema_migration WHERE id=$1",
        [id],
      );
      if (!migration.rows.length)
        await this.sql.exec(
          readFileSync(
            new URL(`./migrations/${id}.sql`, import.meta.url),
            "utf8",
          ),
        );
    }
    await this.sql.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO service_city (id,name,region,country)
          SELECT value->>'id',value->>'name',value->>'region',value->>'country'
          FROM jsonb_array_elements($1::jsonb)
          ON CONFLICT (id) DO UPDATE SET name=excluded.name,region=excluded.region,country=excluded.country`,
        [JSON.stringify(serviceCities)],
      );
      await tx.query(
        `INSERT INTO prototype_dataset(namespace,data) VALUES('__catalog__','{}') ON CONFLICT DO NOTHING`,
      );
      for (const [kind, table, rows] of [
        ["category", tables.categories, builtInCatalog.categories],
        ["subcategory", tables.categories, builtInCatalog.subcategories],
        ["service", tables.services, builtInCatalog.services],
      ] as const) {
        await tx.query(
          `DELETE FROM ${table} WHERE namespace='__catalog__' AND kind=$1`,
          [kind],
        );
        await tx.query(
          `INSERT INTO ${table}(namespace,id,position,kind,data) SELECT '__catalog__',value->>'id',ordinality::int,$1,value FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY`,
          [kind, JSON.stringify(rows)],
        );
      }
    });
  }
  async saveState(
    namespace: string,
    state: DemoState,
    saveRelated?: (tx: Transaction) => Promise<void>,
  ) {
    const parsed = stateSchema.parse(state);
    if (!hasValidRelations(parsed)) throw Error("Invalid database state");
    await this.sql.transaction(async (tx) => {
      const { professionals, projects, favorites, favoritesByOwner, ...rest } =
        parsed;
      const metadata = {
        version: parsed.version,
        seedRevision: parsed.seedRevision,
        credentialAlertDays: parsed.credentialAlertDays,
        territory: parsed.territory,
        estimating: parsed.estimating,
        favoriteOwners: Object.keys(favoritesByOwner || {}),
      };
      await tx.query(
        `INSERT INTO prototype_dataset(namespace,data) VALUES($1,$2) ON CONFLICT(namespace) DO UPDATE SET data=excluded.data`,
        [namespace, JSON.stringify(metadata)],
      );
      for (const table of stateTables)
        await tx.query(`DELETE FROM ${table} WHERE namespace=$1`, [namespace]);
      const insert = async (table: string, rows: any[], kind = "") => {
        if (!rows.length) return;
        await tx.query(
          `INSERT INTO ${table}(namespace,id,position,parent_id,kind,data) SELECT $1,COALESCE(value->>'_key',value->>'id'),ordinality::int,COALESCE(value->>'_parent',''),$2,value-'_key'-'_parent' FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY`,
          [namespace, kind, JSON.stringify(rows)],
        );
      };
      await insert(
        tables.professionals,
        professionals.map(({ credentials, portfolio, ...p }) => p),
        "contractor",
      );
      await tx.query(
        `INSERT INTO contractor_specialty(namespace,contractor_id,specialty_kind,specialty_id,is_primary,position)
          SELECT $1, row->>'contractor', row->>'kind', row->>'id', (row->>'primary')::boolean, (row->>'position')::integer
          FROM jsonb_array_elements($2::jsonb) row`,
        [namespace, JSON.stringify(professionals.flatMap((person) => [
          ...[person.categoryId, ...(person.secondaryCategoryIds ?? [])].map((id, position) => (
            { contractor: person.id, kind: "category", id, primary: position === 0, position }
          )),
          ...(person.subcategoryIds ?? []).map((id, position) => (
            { contractor: person.id, kind: "subcategory", id, primary: false, position }
          )),
        ]))],
      );
      await tx.query(
        `INSERT INTO contractor_city(namespace,contractor_id,city_id,city_name,catalog_id,position)
          SELECT $1, row->>'contractor', row->>'id', row->>'name', row->>'catalogId', (row->>'position')::integer
          FROM jsonb_array_elements($2::jsonb) row ON CONFLICT DO NOTHING`,
        [namespace, JSON.stringify(professionals.flatMap((person) => [
          ...(person.coverageCityIds ?? []).flatMap((id) => {
            const city = serviceCity(id);
            return city ? [{ id, name: city.name, catalogId: id }] : [];
          }),
          ...legacyCoverageNames(person).map((name) => ({ id: "legacy:" + normalize(name.trim()), name, catalogId: null })),
        ].map((city, position) => ({ ...city, contractor: person.id, position }))))],
      );
      await insert(tables.professionals, rest.team, "team");
      await insert(
        tables.credentials,
        professionals.flatMap((p) =>
          p.credentials.map((c) => ({
            ...c,
            _key: JSON.stringify([p.id, c.id]),
            _parent: p.id,
          })),
        ),
      );
      await insert(
        tables.portfolio,
        professionals.flatMap((p) =>
          p.portfolio.map((c) => ({
            ...c,
            _key: JSON.stringify([p.id, c.id]),
            _parent: p.id,
          })),
        ),
      );
      await insert(
        tables.projects,
        projects.map(({ milestones, ...p }) => p),
      );
      await insert(
        tables.milestones,
        projects.flatMap((p) =>
          p.milestones.map((m) => ({
            ...m,
            _key: JSON.stringify([p.id, m.id]),
            _parent: p.id,
          })),
        ),
      );
      await insert(
        tables.favorites,
        Object.entries({
          "demo-owner": favorites,
          ...favoritesByOwner,
        }).flatMap(([owner, ids]) =>
          ids.map((id) => ({
            id,
            _key: JSON.stringify([owner, id]),
            _parent: owner,
          })),
        ),
      );
      await insert(tables.requests, rest.requests);
      await insert(tables.proposals, rest.proposals);
      await insert(tables.messages, rest.messages);
      await insert(tables.materials, rest.materials);
      await insert(
        tables.audit,
        rest.audit.map((event, index) => ({ ...event, _key: String(index) })),
      );
      await saveRelated?.(tx);
    });
  }
  async loadStates(): Promise<Map<string, DemoState>> {
    const result = new Map<string, DemoState>();
    for (const dataset of (
      await this.sql.query<{ namespace: string; data: any }>(
        `SELECT namespace,data FROM prototype_dataset WHERE namespace<>'__catalog__' AND data->>'version'='1'`,
      )
    ).rows) {
      const read = async (table: string, kind?: string): Promise<Row[]> =>
        (
          await this.sql.query<Row>(
            `SELECT id,parent_id,kind,data FROM ${table} WHERE namespace=$1 ${kind ? "AND kind=$2" : ""} ORDER BY position`,
            kind ? [dataset.namespace, kind] : [dataset.namespace],
          )
        ).rows;
      const people = await read(tables.professionals, "contractor"),
        credentials = await read(tables.credentials),
        portfolio = await read(tables.portfolio),
        milestones = await read(tables.milestones),
        favoriteRows = await read(tables.favorites);
      const specialties = (await this.sql.query<{
        contractor_id: string; specialty_kind: string; specialty_id: string; is_primary: boolean;
      }>("SELECT contractor_id,specialty_kind,specialty_id,is_primary FROM contractor_specialty WHERE namespace=$1 ORDER BY position", [dataset.namespace])).rows;
      const cities = (await this.sql.query<{
        contractor_id: string; city_name: string; catalog_id: string | null;
      }>("SELECT contractor_id,city_name,catalog_id FROM contractor_city WHERE namespace=$1 ORDER BY position", [dataset.namespace])).rows;
      const favoritesByOwner: Record<string, string[]> = Object.fromEntries(
        (dataset.data.favoriteOwners || []).map((id: string) => [id, []]),
      );
      for (const row of favoriteRows)
        if (row.parent_id !== "demo-owner")
          (favoritesByOwner[row.parent_id] ||= []).push(row.data.id);
      const state = {
        version: 1,
        seedRevision: dataset.data.seedRevision,
        credentialAlertDays: dataset.data.credentialAlertDays,
        territory: dataset.data.territory,
        estimating: dataset.data.estimating,
        professionals: people.map((p) => ({
          ...p.data,
          categoryId: specialties.find((row) => row.contractor_id === p.id && row.is_primary)?.specialty_id ?? p.data.categoryId,
          secondaryCategoryIds: specialties.filter((row) => row.contractor_id === p.id &&
            row.specialty_kind === "category" && !row.is_primary).map((row) => row.specialty_id),
          subcategoryIds: Array.isArray(p.data.subcategoryIds)
            ? specialties.filter((row) => row.contractor_id === p.id && row.specialty_kind === "subcategory").map((row) => row.specialty_id)
            : undefined,
          coverage: cities.some((row) => row.contractor_id === p.id)
            ? [...new Set(cities.filter((row) => row.contractor_id === p.id).map((row) => row.city_name))]
            : p.data.coverage,
          coverageCityIds: Array.isArray(p.data.coverageCityIds)
            ? cities.flatMap((row) => row.contractor_id === p.id && row.catalog_id ? [row.catalog_id] : [])
            : undefined,
          credentials: credentials
            .filter((c) => c.parent_id === p.id)
            .map((c) => c.data),
          portfolio: portfolio
            .filter((c) => c.parent_id === p.id)
            .map((c) => c.data),
        })),
        requests: (await read(tables.requests)).map((r) => r.data),
        proposals: (await read(tables.proposals)).map((r) => r.data),
        projects: (await read(tables.projects)).map((p) => ({
          ...p.data,
          milestones: milestones
            .filter((m) => m.parent_id === p.id)
            .map((m) => m.data),
        })),
        favorites: favoriteRows
          .filter((r) => r.parent_id === "demo-owner")
          .map((r) => r.data.id),
        ...(Object.keys(favoritesByOwner).length ? { favoritesByOwner } : {}),
        messages: (await read(tables.messages)).map((r) => r.data),
        materials: (await read(tables.materials)).map((r) => r.data),
        team: (await read(tables.professionals, "team")).map((r) => r.data),
        audit: (await read(tables.audit)).map((r) => r.data),
      };
      const parsed = stateSchema.parse(state);
      let locationsAdded = false;
      for (const person of parsed.professionals) {
        if (person.location === undefined) {
          person.location = cityLocation(
            person.city,
            person.region,
            person.country,
          );
          locationsAdded = true;
        }
      }
      if (!hasValidRelations(parsed))
        throw Error("Invalid persisted relations");
      result.set(dataset.namespace, parsed);
      if (locationsAdded) await this.saveState(dataset.namespace, parsed);
    }
    return result;
  }
  async saveAccounts(accounts: StoredAccount[]) {
    await this.sql.transaction(async (tx) => {
      for (const account of accounts) {
        await tx.query(
          `INSERT INTO prototype_dataset(namespace,data) VALUES($1,'{}') ON CONFLICT DO NOTHING`,
          [account.namespace],
        );
        await tx.query(
          `INSERT INTO res_users(namespace,id,position,data) VALUES($1,$2,0,$3) ON CONFLICT(namespace,kind,id) DO UPDATE SET data=excluded.data`,
          [account.namespace, account.id, JSON.stringify(account)],
        );
      }
    });
  }
  async loadAccounts(): Promise<StoredAccount[]> {
    return (
      await this.sql.query<{ data: StoredAccount }>(
        `SELECT data FROM res_users ORDER BY namespace,id`,
      )
    ).rows.map((row) => row.data);
  }
  async importLegacy(file: string) {
    const key = "legacy-json:" + resolve(file);
    if (
      (
        await this.sql.query("SELECT id FROM schema_migration WHERE id=$1", [
          key,
        ])
      ).rows.length
    )
      return;
    if (existsSync(file)) {
      for (const [namespace, state] of Object.entries(
        JSON.parse(readFileSync(file, "utf8")),
      )) {
        const parsed = stateSchema.parse(state);
        if (!hasValidRelations(parsed)) throw Error("Invalid legacy relations");
        await this.saveState(namespace, parsed);
      }
    }
    const accountsFile = file.replace(/\.json$/, ".accounts.json");
    if (existsSync(accountsFile))
      await this.saveAccounts(JSON.parse(readFileSync(accountsFile, "utf8")));
    await this.sql.query("INSERT INTO schema_migration(id) VALUES($1)", [key]);
  }
  async close() {
    await this.sql.close();
  }
}
