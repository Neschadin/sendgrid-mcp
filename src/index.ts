#!/usr/bin/env bun
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { SendGridClient } from './client';
import { buildServerInstructions, loadConfig } from './config';
import { startHttpServer } from './http';
import { logError, logInfo, logWarn } from './logger';
import { loadSendgridSkills } from './mcp_skills';
import { buildServer } from './server';
import {
  startWebhookReceiverFromEnv,
  stopWebhookReceiver,
} from './webhook_receiver';

async function main() {
  const env = loadConfig();
  if (!env.apiKey.startsWith('SG.')) {
    logWarn('SENDGRID_API_KEY does not start with SG.');
  }
  try {
    startWebhookReceiverFromEnv();
  } catch (error) {
    logWarn(`Webhook receiver not started: ${String(error)}`);
  }
  const client = new SendGridClient(env.apiKey, env.apiBaseUrl, {
    onBehalfOf: env.onBehalfOf,
    preferEmailLogs: env.preferEmailLogs,
  });
  const instructions = buildServerInstructions(env);
  const skills = await loadSendgridSkills();
  const factory = () => {
    const server = buildServer(
      client,
      env.fromEmail,
      env.fromName,
      instructions,
      skills,
    );
    server.server.onclose = () => {
      logInfo('Transport closed');
      stopWebhookReceiver();
    };
    return server;
  };

  if (env.transport === 'http' && env.http) {
    const endpoint = startHttpServer({ factory, http: env.http });
    let shuttingDown = false;
    const shutdown = async (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logInfo(`Shutdown requested (${signal})`);
      try {
        await endpoint.stop();
      } finally {
        stopWebhookReceiver();
        process.exit(0);
      }
    };
    process.on('SIGINT', () => {
      void shutdown('SIGINT');
    });
    process.on('SIGTERM', () => {
      void shutdown('SIGTERM');
    });
    logInfo('Server started');
    return;
  }

  const handle = serveStdio(factory, {
    onerror: (error) => {
      logError(`MCP transport error: ${error.message}`);
    },
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logInfo(`Shutdown requested (${signal})`);
    try {
      await handle.close();
    } finally {
      stopWebhookReceiver();
      process.exit(0);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  logInfo('Server started');
}

main().catch((err) => {
  logError(`Fatal: ${String(err)}`);
  stopWebhookReceiver();
  process.exit(1);
});
