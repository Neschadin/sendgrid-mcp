import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { SkillCatalog } from '@modelcontextprotocol/server/ext/skills';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import { logInfo, logWarn } from './logger';

export function skillsDirectory(): string {
  return fileURLToPath(new URL('../skills', import.meta.url));
}

export async function loadSendgridSkills(): Promise<SkillCatalog | undefined> {
  const root = skillsDirectory();
  if (!existsSync(root)) {
    logWarn(`Skills folder missing at ${root}; Skills over MCP is disabled.`);
    return undefined;
  }

  const skills = await loadSkills(root, {
    strict: true,
    onWarning: ({ path, message }) => {
      logWarn(`skills: ${path}: ${message}`);
    },
  });
  logInfo(
    `Loaded ${skills.entries.length} MCP skill(s): ${skills.entries
      .map((entry) => entry.frontmatter.name)
      .join(', ')}`,
  );
  return skills;
}
