import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

// The table in docs/architecture.md explains these rules. Change both together.
const ENTRY_FILES = ["app.ts", "main.ts", "openapi.ts", "server.ts"];
/** Which other modules each module may call. */
const MODULES: Record<string, string[]> = {
  people: [],
  notify: ["people"],
  schedule: ["people", "notify"],
  posts: ["people", "schedule", "notify"],
  vault: [],
};

/** The part of src/ a file belongs to, or undefined when there is no place for it. */
function partOf(file: string): string | undefined {
  const [src, folder = "", name = "", ...rest] = file.split("/");
  if (src !== "src") return undefined;
  if (name === "") return ENTRY_FILES.includes(folder) ? "entry" : undefined;
  if (folder === "core" || folder === "db") return folder;
  return folder === "modules" && rest.length > 0 && name in MODULES ? name : undefined;
}

function problems(file: string, code: string): string[] {
  const from = partOf(file);
  if (!from) return [`${file}: no place for this file in docs/architecture.md`];

  // Comments may stand between the keyword and the path.
  const imports = code.matchAll(
    /(?:\bfrom|\bimport)\s*\(?(?:\s|\/\*.*?\*\/|\/\/[^\n]*\n)*["'`](\.[^"'`]*)["'`]/gs,
  );
  return [...imports].flatMap(([, specifier = ""]) => {
    const target = path.posix.join(path.posix.dirname(file), specifier);
    const to = partOf(target);
    if (to === from || target === "package.json") return [];

    const isModule = to !== undefined && to in MODULES;
    const allowed = isModule
      ? target === `src/modules/${to}/index.ts` && (from === "entry" || MODULES[from]?.includes(to))
      : to === "core" || to === "db";
    return allowed ? [] : [`${file} must not import ${target}`];
  });
}

test("every file in src/ has a place and imports only what its place allows", () => {
  const files = globSync("src/**/*.{ts,tsx,mts,cts,js,mjs,cjs}");
  expect(files.length).toBeGreaterThan(10);
  expect(files.flatMap((file) => problems(file, readFileSync(file, "utf8")))).toEqual([]);
});

test.each([
  ["src/app.ts", "./modules/posts/index.ts"],
  ["src/modules/posts/service.ts", "./repository.ts"],
  ["src/modules/posts/service.ts", "../schedule/index.ts"],
  ["src/modules/posts/service.ts", "../../core/http.ts"],
  ["src/modules/notify/jobs.ts", "../people/index.ts"],
])("%s may import %s", (file, specifier) => {
  expect(problems(file, `import { x } from "${specifier}";`)).toEqual([]);
});

test.each([
  ["another module past its index.ts", "src/modules/posts/service.ts", "../schedule/repository.ts"],
  ["a module that calls nobody", "src/modules/people/service.ts", "../notify/index.ts"],
  ["against the direction", "src/modules/schedule/service.ts", "../posts/index.ts"],
  ["the gradebook", "src/modules/posts/service.ts", "../vault/index.ts"],
  ["from the gradebook", "src/modules/vault/service.ts", "../people/index.ts"],
  ["a module from core", "src/core/auth.ts", "../modules/people/index.ts"],
  ["a module from the database", "src/db/database.ts", "../modules/people/index.ts"],
  ["the inside of a module from the app", "src/app.ts", "./modules/people/routes.ts"],
  ["the app from a module", "src/modules/people/service.ts", "../../app.ts"],
  ["test code", "src/core/auth.ts", "../../tests/support.ts"],
])("the check refuses %s", (_name, file, specifier) => {
  for (const code of [
    `import { x } from "${specifier}";`,
    `import type { X } from '${specifier}';`,
    `import {\n  x,\n} from "${specifier}";`,
    `export * from "${specifier}";`,
    `import "${specifier}";`,
    `await import("${specifier}");`,
    `await import(/* later */ "${specifier}");`,
    `await import(\n  // later\n  "${specifier}"\n);`,
  ]) {
    expect(problems(file, code), code).toHaveLength(1);
  }
});

test.each([
  "src/utils/text.ts",
  "src/helpers.ts",
  "src/modules/shared.ts",
  "src/modules/clubs/service.ts",
])("the check refuses a new place: %s", (file) => {
  expect(problems(file, "")).toHaveLength(1);
});
