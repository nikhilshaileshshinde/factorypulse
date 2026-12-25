// Runs once before the API tests: prepares a separate test database.
import type { TestProject } from "vitest/node";
import { prepareTestDatabase, testDatabaseUrl } from "./testDatabase.ts";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject): Promise<void> {
  const url = testDatabaseUrl();
  await prepareTestDatabase(url);
  project.provide("databaseUrl", url);
}
