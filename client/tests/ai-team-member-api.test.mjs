import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "./load-source.mjs";

function client(
  responder = () =>
    new Response(JSON.stringify({ id: "ai-identity" }), {
      headers: { "Content-Type": "application/json" },
    }),
) {
  const calls = [];

  const api = loadSource("../src/lib/api.ts", {
    process: { env: { NEXT_PUBLIC_API_URL: "http://api.test" } },
    URLSearchParams,
    FormData,
    File,
    fetch: async (url, options) => {
      calls.push({ url, ...options });
      return responder(url, options);
    },
  });

  return { api, calls };
}

test("AI identities use workspace scope, pagination and bearer authentication", async () => {
  const { api, calls } = client();

  await api.getWorkspaceAIIdentities("access", "team / one", 2);

  assert.equal(
    calls[0].url,
    "http://api.test/api/v1/workspaces/team%20%2F%20one/ai-identities/?page=2",
  );
  assert.equal(calls[0].headers.Authorization, "Bearer access");
  assert.equal(calls[0].credentials, "include");
});

test("creating an AI identity sends only the supplied identity details", async () => {
  const { api, calls } = client();

  await api.createWorkspaceAIIdentity("access", "team", {
    name: "Research Assistant",
    description: "Analyzes project data",
  });

  assert.equal(
    calls[0].url,
    "http://api.test/api/v1/workspaces/team/ai-identities/",
  );
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(JSON.parse(calls[0].body), {
    name: "Research Assistant",
    description: "Analyzes project data",
  });
});

test("project AI members use project scope and pagination", async () => {
  const { api, calls } = client();

  await api.getProjectAIMembers("access", "team", "project", 3);

  assert.equal(
    calls[0].url,
    "http://api.test/api/v1/workspaces/team/projects/project/ai-members/?page=3",
  );
  assert.equal(calls[0].headers.Authorization, "Bearer access");
});

test("adding an AI member sends the AI identity ID", async () => {
  const { api, calls } = client();

  await api.addProjectAIMember("access", "team", "project", "ai-identity-42");

  assert.equal(calls[0].method, "POST");
  assert.equal(
    calls[0].url,
    "http://api.test/api/v1/workspaces/team/projects/project/ai-members/",
  );
  assert.deepEqual(JSON.parse(calls[0].body), {
    ai_identity_id: "ai-identity-42",
  });
});

test("removing an AI member uses the membership ID and accepts an empty 204 response", async () => {
  const { api, calls } = client(() => new Response(null, { status: 204 }));

  assert.equal(
    await api.removeProjectAIMember(
      "access",
      "team",
      "project",
      "membership-42",
    ),
    null,
  );

  assert.equal(calls[0].method, "DELETE");
  assert.equal(
    calls[0].url,
    "http://api.test/api/v1/workspaces/team/projects/project/ai-members/membership-42/",
  );
});
