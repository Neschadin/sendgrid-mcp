import { describe, expect, test } from "bun:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import type { SendGridClient } from "../src/client";
import { buildServer } from "../src/server";
import { loadSendgridSkills } from "../src/mcp_skills";
import { emitCapturedWebhookEvents } from "../src/mcp_events";
import { getRegisteredToolCount } from "../src/tools/tool_utils";

const client = new Proxy(
  {},
  {
    get(_target, property) {
      if (typeof property !== "string") return undefined;
      return () => {
        throw new Error(
          `Extension test should only register tools; unexpected client call: ${property}`,
        );
      };
    },
  },
) as SendGridClient;

describe("MCP skills", () => {
  test("lists and verifies every published skill file", async () => {
    const skills = await loadSendgridSkills();
    expect(skills).toBeDefined();
    expect(skills?.entries.length).toBe(4);

    const server = buildServer(
      client,
      "sender@example.com",
      "SendGrid MCP",
      "test",
      skills,
    );
    expect(getRegisteredToolCount()).toBeGreaterThanOrEqual(60);

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    const mcpClient = new Client({ name: "skills-check", version: "0.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      mcpClient.connect(clientTransport),
    ]);

    const skillsClient = new SkillsClient(mcpClient);
    expect(skillsClient.supported).toBe(true);
    const { skills: listed } = await skillsClient.list();
    expect(listed.length).toBe(4);

    for (const entry of listed) {
      const files =
        entry.resources === "dynamic"
          ? [entry.uri]
          : entry.resources.map((file) => file.uri);
      for (const uri of files) {
        const file = await skillsClient.read(entry, uri);
        expect(file.verified).toBe(true);
      }
    }

    await mcpClient.close();
    await server.close();
  });
});

describe("MCP events", () => {
  test("emitCapturedWebhookEvents accepts a captured bounce payload", async () => {
    await emitCapturedWebhookEvents([
      {
        receivedAt: "2026-12-20T00:00:00.000Z",
        signatureVerified: true,
        payload: {
          event: "bounce",
          email: "user@example.com",
          sg_event_id: "evt-1",
          sg_message_id: "msg-1",
          reason: "550 mailbox unavailable",
        },
      },
    ]);
  });
});
