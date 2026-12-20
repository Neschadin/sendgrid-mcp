import { join } from 'node:path';
import type { SkillCatalog } from '@modelcontextprotocol/server/ext/skills';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import { logInfo, logWarn } from './logger';

export function skillsDirectory(): string {
  return join(import.meta.dir, '..', 'skills');
}

async function directoryExists(path: string): Promise<boolean> {
  try {
    return (await Bun.file(path).stat()).isDirectory();
  } catch {
    return false;
  }
}

export async function loadSendgridSkills(): Promise<SkillCatalog | undefined> {
  const root = skillsDirectory();
  if (!(await directoryExists(root))) {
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
