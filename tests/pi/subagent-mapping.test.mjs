// This fork's pi-tools.md maps Claude's subagent tools to pi-subagents. The lists are
// what a parent session has with pi-subagents 0.91.0; update them with the mapping.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const text = readFileSync(new URL("../../plugins/pstack/skills/poteto-mode/references/pi-tools.md", import.meta.url), "utf8");
const declared = ["subagent", "subagent_agents", "subagent_status", "subagent_steer", "subagent_resume", "subagent_stop", "subagent_wait", "subagent_reply", "subagent_workflow", "contact_supervisor"];
const deferred = ["schedule", "mission", "lane", "worktree", "agent_edit", "refine", "watchdog", "inspector", "project", "spawn_budget", "child_command", "dismiss"].map((name) => `subagent_${name}`);

test("pi-tools.md names every subagent tool a session starts with", () => {
  expect(declared.filter((name) => !text.includes(`\`${name}\``) && !text.includes(`\`${name}(`))).toEqual([]);
});

test("pi-tools.md names no subagent tool pi-subagents lacks", () => {
  const named = new Set(text.match(/\b(?:subagents?_[a-z_]+|bg_wait)\b/g));
  named.delete("subagent_type");
  expect([...named].filter((name) => !declared.includes(name) && !deferred.includes(name))).toEqual([]);
  expect(text).not.toMatch(/\baction: "/);
});
