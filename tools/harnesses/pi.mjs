import { code, PLUGIN, SKILLS } from "../plugin.mjs";
import { fromRepoRoot, MODEL_SHEET_JS, OFF_CASES, panelSkills } from "./shared.mjs";

const PI_PACKAGE = { skills: SKILLS, extensions: `${PLUGIN}/pi/index.ts` };

// The pstack Pi extension resolves each Claude alias a skill names through the
// table of the session's provider, or the fallback table on any other provider,
// so every table maps exactly the available aliases to that provider's models.
function checkPiModels(pi, { raw, fail, isObject }) {
  for (const key of Object.keys(pi)) {
    if (!["fallback", "models", "preferred", "minimaxFlagship"].includes(key)) fail(`pi names "${key}"; its keys are "fallback", "models", "preferred" and "minimaxFlagship"`);
  }
  if (pi.minimaxFlagship !== undefined && (typeof pi.minimaxFlagship !== "string" || !/^[^/\s]+$/.test(pi.minimaxFlagship))) {
    fail("pi.minimaxFlagship must be a bare MiniMax model ID");
  }
  if (!isObject(pi.models)) fail('pi needs a "models" object');
  if (!Object.hasOwn(pi.models, pi.fallback)) fail(`pi.fallback "${pi.fallback}" is not a provider in pi.models`);
  const checkTable = (at, provider, table) => {
    if (!isObject(table)) fail(`${at} must be an object`);
    for (const [alias, id] of Object.entries(table)) {
      if (!raw.available.includes(alias)) fail(`${at} names "${alias}", which is not in available`);
      if (typeof id !== "string" || !id.startsWith(`${provider}/`) || /\s/.test(id) || id === `${provider}/`) {
        fail(`${at} "${alias}" is "${id}", not a ${provider}/<id>`);
      }
    }
  };
  for (const [provider, table] of Object.entries(pi.models)) {
    const at = `pi.models.${provider}`;
    checkTable(at, provider, table);
    for (const alias of raw.available) {
      if (!Object.hasOwn(table, alias)) fail(`${at} has no Pi model for "${alias}"`);
    }
  }
  // Models the oldest supported Pi does not list, so the catalog check covers only pi.models.
  if (pi.preferred === undefined) return;
  if (!isObject(pi.preferred)) fail("pi.preferred must be an object");
  for (const [provider, table] of Object.entries(pi.preferred)) {
    if (!Object.hasOwn(pi.models, provider)) fail(`pi.preferred "${provider}" is not a provider in pi.models`);
    checkTable(`pi.preferred.${provider}`, provider, table);
  }
}

export function piModelNamesSection(models) {
  const { fallback, minimaxFlagship, preferred = {}, models: tables } = models.pi;
  const columns = Object.keys(tables);
  const table =
    `| Alias | ${columns.map(code).join(" | ")} |\n| --- |${" --- |".repeat(columns.length)}\n` +
    models.available.map((alias) => `| ${code(alias)} | ${columns.map((p) => code(tables[p][alias])).join(" | ")} |`).join("\n");
  return (
    "Skills name models by the Claude aliases in their Models sections. pi-subagents has no aliases: `model` on a " +
    "`subagent` launch is an exact `provider/id`, so translate each alias before the call. Use the sheet's role " +
    "value when it is already a full ID. Otherwise use the alias's entry in the sheet's `pi models:` line. With no " +
    "entry, use this table, which lists the catalog-compatible defaults for the provider the session's current model " +
    `comes from. Other providers use the ${code(fallback)} column.\n\n` +
    table +
    `\n\nOn the two OpenAI providers, first look for the Codex default (${code(models.codex.default)} for ${code(models.tiers.default)}), ` +
    `worker (${code(models.codex.worker)} for ${code(models.tiers.worker)}), or strongest model (${code(models.codex.strongest)} for ${code(models.tiers.strongest)}) ` +
    "in the session's model registry. When that model is absent, use the ID in the table. `pi --list-models` prints the registry." +
    (minimaxFlagship ? ` For the strongest alias (${code(models.tiers.strongest)}), both MiniMax providers take ${code(minimaxFlagship)} when the session's model registry lists it, and the ID in the table otherwise.` : "") +
    Object.entries(preferred)
      .map(([provider, newer]) => {
        const runs = Object.entries(newer).map(([alias, id]) => `${code(alias)} runs ${code(id)}`);
        return ` The ${code(provider)} column's ${runs.join(" and its ")} when the session's model registry lists that model, and the ID in the table otherwise.`;
      })
      .join("") +
    "\n\nA `pi models: opus=<provider/id>, sonnet=<provider/id>` line in the Pi override sheet points each alias " +
    "it names at a Pi model, whatever the session's provider. Add one when the session's provider has no " +
    `column above and Pi has no credentials for ${code(fallback)}. Pi warns that Anthropic bills Claude used through ` +
    "Pi per token, as extra usage, even on a Claude subscription.\n\n" +
    "`subagent` has no effort parameter. A role's `@<level>`, or the sheet's `default effort` level, becomes a " +
    "suffix on the model: `gateway/glm-5.3:high`. Where a skill says to pass an `effort`, use the suffix. `session` " +
    "adds none, so the child runs at its agent file's `thinking:`, else at the parent's current level. A level above " +
    "`subagents.maxThinking` in Pi's settings fails the launch. No model in this profile has `xhigh`, so do not use " +
    "it, though `/setup-pstack` offers it.\n\n" +
    "For `inherit-parent` or `auto`, omit `model`, as the skills say. The child then runs on the model its agent " +
    "file names, and on the parent's model only when the file names none. An unknown or ambiguous `model` fails with " +
    "the closest IDs. Where `subagents.modelScope` limits an agent to its own model, as in this profile, any other " +
    "`model` on it is refused, so pick for each seat an agent that accepts the seat's model. In a `tasks` run the " +
    "launch still returns an id and only that child fails, so check that every seat answered.\n\n" +
    `Diverse-model panels (${panelSkills(models)}) stay diverse only while their seats resolve to distinct models. ` +
    "Pass each seat's own `model`. If one model family is all you can reach, vary the reasoning level and note in " +
    "the verdict that diversity was reduced.\n\n" +
    "`/setup-pstack` writes the configured model list. On Pi, keep the aliases and remap them with `pi models:`."
  );
}

// `pi install` reads the repo-root package.json's `pi` key. A path there that
// does not exist loads nothing without failing the install, and an entry the
// key omits never loads, so both directions are checked here.
export function validatePiPackage(text, { pathExists }) {
  const manifest = JSON.parse(text);
  const fail = (message) => {
    throw new Error(`package.json: ${message}`);
  };
  if (!manifest.keywords?.includes("pi-package")) fail('keywords must include "pi-package"');
  if (Object.keys(manifest.dependencies ?? {}).length) fail("the Pi package has no runtime dependencies");
  for (const [key, required] of Object.entries(PI_PACKAGE)) {
    const listed = manifest.pi?.[key] ?? [];
    for (const path of listed) {
      if (!pathExists(path.replace(/^\.\//, ""))) fail(`pi.${key} names ${path}, which does not exist`);
    }
    if (!listed.includes(`./${required}`)) fail(`pi.${key} must list ./${required}`);
  }
}

export default {
  id: "pi",
  install: "pi",
  name: "Pi",
  routing: "module",
  envOptOut: "sheet-only",
  key: "pi",
  mapping: "pi-tools.md",
  modelNames: piModelNamesSection,
  windowsHook: { form: "module", file: "pi/index.ts" },
  sheetReaders: [{ file: `${PLUGIN}/pi/config.ts`, through: [MODEL_SHEET_JS], cases: "tests/pi/prompt.test.mjs" }],
  reflect: { folder: "`.pi/skills/<skill>/`", stated: "copy the skill folder there: `.pi/skills/<skill>/` for a project copy" },
  sessionHookOff: { form: "keeps-roles", cases: OFF_CASES },
  wakeUp: [
    { when: "an interactive session", answer: "able", stated: "count an interactive session as able to wake itself while Pi stays open" },
    { when: "a print or JSON mode run, or a child agent", answer: "unable", stated: "Count a print or JSON mode run, or a child agent, as unable to wake itself" },
  ],
  checkModels: checkPiModels,
  manifest: "package.json",
  validate: ({ text, pathExists }) => validatePiPackage(text, { pathExists }),
  hookSources: (manifest) => manifest.pi.extensions.map(fromRepoRoot),
};
