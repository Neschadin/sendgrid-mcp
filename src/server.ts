import { McpServer } from '@modelcontextprotocol/server';
import type { SkillCatalog } from '@modelcontextprotocol/server/ext/skills';
import { version } from '../package.json';
import type { SendGridClient } from './client';
import { MAX_TOOL_INPUT_ELEMENTS } from './config';
import { sdkLogger } from './logger';
import { sendgridEvents } from './mcp_events';
import { registerAccountTools } from './tools/account';
import { registerConsoleSettingsTools } from './tools/console_settings';
import { registerDiagnosticsTools } from './tools/diagnostics';
import { registerEmailTools } from './tools/email';
import { registerPreflightTools } from './tools/preflight';
import { registerSyncTools } from './tools/sync';
import { registerTemplateTools } from './tools/templates';

export function buildServer(
  client: SendGridClient,
  fromEmail: string,
  fromName: string,
  instructions: string,
  skills?: SkillCatalog,
): McpServer {
  const server = new McpServer(
    {
      name: 'sendgrid-mcp-server',
      version,
    },
    {
      instructions,
      maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS,
      logger: sdkLogger,
      extensions: skills ? [skills, sendgridEvents] : [sendgridEvents],
    },
  );

  registerTemplateTools(server, client);
  registerEmailTools(server, client, fromEmail, fromName);
  registerPreflightTools(server, client);
  registerDiagnosticsTools(server, client);
  registerSyncTools(server, client);
  registerAccountTools(server, client);
  registerConsoleSettingsTools(server, client);

  return server;
}
