import { loadSource } from "./load-source.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const locale = loadSource("../src/lib/locale.ts");
const utils = loadSource(
  "../src/app/dashboard/workspaces/[slug]/projects/[projectId]/tasks/task-utils.ts",
  { URLSearchParams, Date, Intl, require: () => locale },
);

function moveClient() {
  const calls = [];
  const api = {
    getTask: () => { throw new Error("Client must not read positions before moving"); },
    getTasks: () => { throw new Error("Client must not read column counts before moving"); },
    moveTask: async (...args) => { calls.push(args); return { id: "task" }; },
  };
  const exports = loadSource("../src/app/dashboard/workspaces/[slug]/projects/[projectId]/tasks/task-moves.ts", { require: () => api });
  return { move: exports.moveTaskToPosition, calls };
}

test("drop targets are sent by ID without a client-side position snapshot", async () => {
  const { move, calls } = moveClient();
  await move("token", "team", "project", "task", { board_list: "first" }, "target");
  assert.deepEqual(calls[0].slice(0,5), ["token", "team", "project", "task", { board_list: "first" }]);
  assert.equal(JSON.stringify(calls[0][5]), JSON.stringify({ before_task: "target" }));
});

test("board moves preserve the loaded pages and update only the affected lists", () => {
  const { applyBoardMove } = loadSource(
    "../src/app/dashboard/workspaces/[slug]/projects/[projectId]/tasks/task-moves.ts",
    { require: () => ({}) },
  );
  const task = { id: "moving", board_list: "a", status: "done" };
  const other = { id: "other", board_list: "a" };
  const board = {
    a: { page: 1, count: 2, results: [task, other] },
    b: { page: 1, count: 5, next: "page2", results: ["1", "2", "3", "4"].map(id => ({ id })) },
    c: { page: 1, count: 0, results: [] },
  };
  const updated = applyBoardMove(board, "a", { ...task, board_list: "b" }, "2", false);
  assert.equal(updated.c, board.c);
  assert.equal(updated.a.count, 1);
  assert.equal(updated.b.count, 6);
  assert.deepEqual(Array.from(updated.b.results, row => row.id), ["1", "moving", "2", "3"]);
  assert.equal(updated.b.results[1].status, "done");
  assert.equal(board.a.results.length, 2);
  const reOrdered = applyBoardMove(updated, "b", updated.b.results[1], null, true);
  assert.equal(reOrdered.b.count, 6);
  assert.equal(reOrdered.b.results[0].id, "moving");
});

test("a paginated column stops reading when the last page disappears after a move", async () => {
  const calls = [];
  const { readBoardColumn } = loadSource(
    "../src/app/dashboard/workspaces/[slug]/projects/[projectId]/tasks/task-moves.ts",
    { require: () => ({ getTasks: async (_, __, ___, query) => {
      calls.push(query);
      return { next: query.page === 1 ? "more" : null, results: [{ id: query.page }], count: 5 };
    } }) },
  );
  const column = await readBoardColumn("token", "team", "project", { status: ["todo"] }, "a", 3);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].board_list, "a");
  assert.equal(calls[0].status[0], "todo");
  assert.equal(column.page, 2);
  assert.equal(column.results.length, 2);
});

test("a list group is sent to the project in one ordered request", async () => {
  const { api, calls } = client();
  const names = ["شنبه", "یکشنبه", "دوشنبه"];
  await api.createBoardLists("access", "team", "project", names);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "POST");
  assert.match(calls[0].url, /team\/projects\/project\/tasks\/lists\/batch\/$/);
  assert.deepEqual(JSON.parse(calls[0].body), { names });
});

test("checklist edits and self-follow are scoped to one task", async () => {
  const { api, calls } = client();
  const scope = ["access", "team", "project", "task"];
  await api.changeChecklist(...scope, null, { title: "Test" });
  await api.changeChecklist(...scope, "item", { completed: true });
  await api.changeChecklist(...scope, "item", null);
  await api.followTask(...scope, true);
  await api.followTask(...scope, false);
  assert.deepEqual(calls.map(call => call.method), ["POST", "PATCH", "DELETE", "PUT", "DELETE"]);
  assert.deepEqual(JSON.parse(calls[1].body), { completed: true });
  assert.match(calls[2].url, /tasks\/task\/checklist\/item\/$/);
  assert.match(calls[4].url, /tasks\/task\/follow\/$/);
});
test("column endpoints are resolved by the server for first and last placement", async () => {
  const { move, calls } = moveClient();
  await move("token", "team", "project", "task", { board_list: "second" });
  await move("token", "team", "project", "task", { board_list: "second" }, null, true);
  assert.equal(JSON.stringify(calls[0][5]), JSON.stringify({ placement: "last" }));
  assert.equal(JSON.stringify(calls[1][5]), JSON.stringify({ placement: "first" }));
});
function client(
  response = () =>
    new Response(JSON.stringify({ id: "task" }), {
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
      return response();
    },
  });
  return { api, calls };
}

test("board snapshots and task attachments keep the project scope and multipart boundaries", async () => {
  const { api, calls } = client();
  const scope = ["access", "team", "project"];
  await api.getBoardSnapshot(...scope, { search: "a & b", status: ["todo", "done"] });
  assert.match(calls[0].url, /tasks\/board\/\?/);
  assert.equal(new URL(calls[0].url).searchParams.get("search"), "a & b");
  assert.equal(new URL(calls[0].url).searchParams.get("status"), "todo,done");
  const files = [new File(["a"], "a.txt"), new File(["b"], "b.txt")];
  await api.uploadTaskAttachments(...scope, "task", files);
  assert.deepEqual(calls[1].body.getAll("files"), files);
  assert.equal(calls[1].headers["Content-Type"], undefined);
  await api.downloadTaskAttachment(...scope, "task", "file/id");
  await api.deleteTaskAttachment(...scope, "task", "file/id");
  assert.match(calls[2].url, /tasks\/task\/attachments\/file%2Fid\/$/);
  assert.equal(calls[2].cache, "no-store");
  assert.equal(calls[3].method, "DELETE");
});

test("lists use project-scoped paths and renames only change the list name", async () => {
  const { api, calls } = client();
  const list = { name: "تحویل به مشتری" };
  await api.getBoardLists("access", "team", "project/2");
  await api.createBoardList("access", "team", "project/2", list);
  await api.renameBoardList("access", "team", "project/2", "list/1", "Delivered");
  await api.deleteBoardList("access", "team", "project/2", "list/1");
  const base = "/api/v1/workspaces/team/projects/project%2F2/tasks/lists/";
  const item = base + "list%2F1/";
  assert.deepEqual(calls.map(({ url }) => new URL(url).pathname), [base, base, item, item]);
  assert.deepEqual(calls.slice(1).map(({ method }) => method), ["POST", "PATCH", "DELETE"]);
  assert.deepEqual(JSON.parse(calls[1].body), list);
  assert.deepEqual(JSON.parse(calls[2].body), { name: "Delivered" });
});

test("task filtering and moves identify a specific list even when statuses match", async () => {
  const { api, calls } = client();
  const list = { board_list: "review-2" };
  await api.getTasks("access", "team", "project", list);
  await api.moveTask("access", "team", "project", "task", list, { before_task: "next" });
  assert.equal(new URL(calls[0].url).searchParams.get("board_list"), "review-2");
  assert.deepEqual(JSON.parse(calls[1].body), { ...list, before_task: "next" });
});

test("list moves use neighboring IDs, including hidden columns and the end of the board", async () => {
  const lists = ["a", "b", "hidden", "d"].map((id) => ({ id }));
  assert.equal(utils.listMoveTarget(lists, "d", "a"), "a");
  assert.equal(utils.listMoveTarget(lists, "a", "b"), "hidden");
  assert.equal(utils.listMoveTarget(lists, "b", "d"), null);
  assert.equal(utils.listMoveTarget(lists, "b", "b"), undefined);
  assert.equal(utils.listMoveTarget(lists, "missing", "d"), undefined);
  const { api, calls } = client();
  await api.moveBoardList("access", "team", "project", "a/1", "b");
  await api.moveBoardList("access", "team", "project", "b", null);
  assert.equal(new URL(calls[0].url).pathname, "/api/v1/workspaces/team/projects/project/tasks/lists/a%2F1/move/");
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(JSON.parse(calls[0].body), { before_list: "b" });
  assert.deepEqual(JSON.parse(calls[1].body), { before_list: null });
});

test("only default list names follow the interface language", () => {
  const list = { name: "Done", is_default: true };
  const ui = (label) => label === "Done" ? "انجام‌شده" : label;
  assert.equal(utils.boardListName(list, ui), "انجام‌شده");
  assert.equal(utils.boardListName({ ...list, is_default: false }, ui), "Done");
});

test("task filtering sends encoded project scope, multiple statuses, assignee, dates, and pagination", async () => {
  const { api, calls } = client();
  await api.getTasks("access", "team / 1", "project/2", {
    page: 2,
    page_size: 4,
    status: ["todo", "done"],
    assignee: "me",
    search: "token & refresh",
    ordering: "-priority",
    overdue: true,
    due_before: "2026-11-10",
  });
  const url = new URL(calls[0].url);
  assert.equal(
    url.pathname,
    "/api/v1/workspaces/team%20%2F%201/projects/project%2F2/tasks/",
  );
  for (const [key, value] of Object.entries({
    page: "2",
    page_size: "4",
    status: "todo,done",
    assignee: "me",
    search: "token & refresh",
    ordering: "-priority",
    overdue: "true",
    due_before: "2026-11-10",
  }))
    assert.equal(url.searchParams.get(key), value);
  assert.equal(calls[0].headers.Authorization, "Bearer access");
});
test("empty filters are omitted and unassigned is represented without an assignee", async () => {
  const { api, calls } = client();
  await api.getTasks("access", "team", "project", {
    status: [],
    search: "",
    priority: undefined,
    unassigned: true,
  });
  const query = new URL(calls[0].url).searchParams;
  assert.equal(query.get("unassigned"), "true");
  for (const key of ["status", "search", "priority", "assignee"])
    assert.equal(query.has(key), false);
});
test("task create and partial updates preserve explicit removal of assignee and due date", async () => {
  const { api, calls } = client();
  await api.createTask("access", "team", "project", {
    title: "Task",
    description: "Details",
    status: "todo",
    priority: "medium",
    assignee: 7,
    due_date: "2026-11-10",
  });
  await api.updateTask("access", "team", "project", "task", {
    assignee: null,
    due_date: null,
  });
  assert.equal(calls[0].method, "POST");
  assert.equal(JSON.parse(calls[0].body).assignee, 7);
  assert.equal(calls[1].method, "PATCH");
  assert.deepEqual(JSON.parse(calls[1].body), {
    assignee: null,
    due_date: null,
  });
});
test("task retrieval, atomic moves, and deletion use the task-scoped endpoints", async () => {
  const { api, calls } = client();
  await api.getTask("access", "team", "project", "task/1");
  await api.moveTask("access", "team", "project", "task/1", { board_list: "second" }, 3);
  assert.match(calls[0].url, /tasks\/task%2F1\/$/);
  assert.match(calls[1].url, /tasks\/task%2F1\/move\/$/);
  assert.equal(calls[1].method, "POST");
  assert.deepEqual(JSON.parse(calls[1].body), {
    board_list: "second",
    position: 3,
  });
  const deletion = client(() => new Response(null, { status: 204 }));
  assert.equal(
    await deletion.api.deleteTask("access", "team", "project", "task"),
    null,
  );
  assert.equal(deletion.calls[0].method, "DELETE");
});
for (const status of [403, 404, 409, 429])
  test(`task failures retain server status ${status} and explanation`, async () => {
    const { api } = client(
      () =>
        new Response(
          JSON.stringify({ detail: "Only project managers can delete tasks." }),
          { status, headers: { "Content-Type": "application/json" } },
        ),
    );
    await assert.rejects(
      api.deleteTask("access", "team", "project", "task"),
      (e) =>
        e.status === status &&
        e.message === "Only project managers can delete tasks.",
    );
  });
test("invalid assignee and title validation remain available for inline form errors", async () => {
  const { api } = client(
    () =>
      new Response(
        JSON.stringify({
          title: ["Task title cannot be empty."],
          assignee: ["Invalid assignee for this project."],
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
  );
  await assert.rejects(
    api.updateTask("access", "team", "project", "task", { title: "" }),
    (e) =>
      e.errors.title[0] === "Task title cannot be empty." &&
      e.errors.assignee[0] === "Invalid assignee for this project.",
  );
});
test("filter URLs reject malformed values and preserve valid multi-status and member filters", () => {
  const filters = utils.readTaskFilters(
    new URLSearchParams(
      "status=todo,invalid,done,todo&priority=urgent&assignee=7&ordering=-priority&due_before=2026-02-31",
    ),
  );
  assert.equal(
    JSON.stringify(filters.statuses),
    JSON.stringify(["todo", "done"]),
  );
  assert.equal(filters.assignee, "7");
  assert.equal(filters.dueBefore, "");
  assert.equal(filters.ordering, "-priority");
  assert.equal(
    utils.readTaskFilters(
      new URLSearchParams("ordering=invalid&assignee=-1&priority=invalid"),
    ).ordering,
    "position",
  );
  assert.equal(utils.readTaskFilters(new URLSearchParams()).ordering, "position");
  assert.equal(utils.readTaskFilters(new URLSearchParams("ordering=due_date")).ordering, "due_date");
  for (const removed of ["created_at", "-created_at", "-updated_at"]) {
    assert.equal(utils.readTaskFilters(new URLSearchParams({ ordering: removed })).ordering, "position");
  }
});
test("changing filters resets the page while retaining the open task and view", () => {
  const filters = {
    ...utils.emptyTaskFilters,
    assignee: "me",
    statuses: ["todo"],
    search: "refresh",
    overdue: true,
  };
  const url = utils.writeTaskFilters(
    filters,
    new URLSearchParams("page=3&view=list&task=abc&assignee=me"),
  );
  assert.equal(url.has("page"), false);
  assert.equal(url.get("assignee"), "me");
  assert.equal(url.has("unassigned"), false);
  assert.equal(url.get("task"), "abc");
  assert.equal(url.get("view"), "list");
  assert.equal(
    JSON.stringify(utils.readTaskFilters(url)),
    JSON.stringify(filters),
  );
});
test("overdue calculations use calendar days and ignore completed tasks and today's date", () => {
  const today = new Date("2026-11-05T23:59:00Z");
  assert.equal(utils.overdueDays("2026-11-03", "todo", today), 2);
  assert.equal(utils.overdueDays("2026-11-05", "todo", today), 0);
  assert.equal(utils.overdueDays("2026-11-03", "done", today), 0);
  assert.equal(utils.overdueDays(null, "todo", today), 0);
});
test("task edits send changed fields only and distinguish unchanged values from clearing them", () => {
  const input = {
    ...utils.taskInput(),
    title: "Task",
    assignee: 7,
    due_date: "2026-11-10",
  };
  assert.equal(JSON.stringify(utils.taskChanges(input, input)), "{}");
  assert.equal(
    JSON.stringify(
      utils.taskChanges(input, { ...input, assignee: null, due_date: null }),
    ),
    JSON.stringify({ assignee: null, due_date: null }),
  );
});

test("overdue uses the UTC day when local calendars disagree around midnight", () => {
  const east = new Date("2026-11-05T21:30:00Z");
  east.getFullYear = () => 2026; east.getMonth = () => 10; east.getDate = () => 6;
  assert.equal(utils.overdueDays("2026-11-05", "todo", east), 0);
  const west = new Date("2026-11-05T01:00:00Z");
  west.getFullYear = () => 2026; west.getMonth = () => 10; west.getDate = () => 4;
  assert.equal(utils.overdueDays("2026-11-04", "todo", west), 1);
  assert.equal(utils.overdueDays("2026-11-04", "done", west), 0);
});
test("move API serializes anchor and boundary targets without numeric positions", async () => {
  const { api, calls } = client();
  await api.moveTask("access", "team", "project", "task", { board_list: "first" }, { before_task: "target" });
  await api.moveTask("access", "team", "project", "task", { board_list: "second" }, { placement: "last" });
  assert.deepEqual(JSON.parse(calls[0].body), { board_list: "first", before_task: "target" });
  assert.deepEqual(JSON.parse(calls[1].body), { board_list: "second", placement: "last" });
});

test("comment requests are scoped to the task and preserve the requested page and text", async () => {
  const { api, calls } = client();
  const scope = ["access", "team space", "project/1", "task/2"];
  await api.getTaskComments(...scope, 2);
  await api.createTaskComment(...scope, "First line\nSecond line");
  await api.updateTaskComment(...scope, "comment/3", "Edited");
  const collection = "/api/v1/workspaces/team%20space/projects/project%2F1/tasks/task%2F2/comments/";
  assert.equal(new URL(calls[0].url).pathname, collection);
  assert.equal(new URL(calls[0].url).search, "?page=2");
  assert.equal(calls[0].headers.Authorization, "Bearer access");
  assert.equal(new URL(calls[1].url).pathname, collection);
  assert.equal(calls[1].method, "POST");
  assert.deepEqual(JSON.parse(calls[1].body), { body: "First line\nSecond line" });
  assert.equal(new URL(calls[2].url).pathname, `${collection}comment%2F3/`);
  assert.equal(calls[2].method, "PATCH");
  assert.deepEqual(JSON.parse(calls[2].body), { body: "Edited" });
});

test("comment deletion accepts a 204 without attempting to parse a response body", async () => {
  const { api, calls } = client(() => new Response(null, { status: 204 }));
  const result = await api.deleteTaskComment("access", "team", "project", "task", "comment");
  assert.equal(result, null);
  assert.equal(calls[0].method, "DELETE");
  assert.match(calls[0].url, /\/tasks\/task\/comments\/comment\/$/);
});

test("comment write errors retain rate limits and body validation for the composer", async () => {
  for (const [status, payload] of [
    [400, { body: ["Comment cannot exceed 5000 characters."] }],
    [429, { detail: "Request was throttled." }],
  ]) {
    const { api } = client(() => new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    }));
    await assert.rejects(
      api.createTaskComment("access", "team", "project", "task", "Text"),
      (error) => error.status === status &&
        (status === 400 ? error.errors.body[0] === payload.body[0] : error.message === payload.detail),
    );
  }
});

test("replies and attachments use multipart and preserve the existing authenticated download flow", async () => {
  const { api, calls } = client(() => new Response("file body"));
  const scope = ["access", "team", "project", "task"];
  const file = new File(["file body"], "notes.txt");
  await api.createTaskComment(...scope, "Reply", "parent", file);
  assert.equal(calls[0].body.get("reply_to"), "parent");
  assert.equal(calls[0].body.get("body"), "Reply");
  assert.equal(calls[0].body.get("attachment").name, "notes.txt");
  assert.equal(calls[0].headers["Content-Type"], undefined);
  const downloaded = await api.downloadCommentAttachment(...scope, "comment/1");
  assert.equal(await downloaded.text(), "file body");
  assert.equal(calls[1].headers.Authorization, "Bearer access");
  assert.ok(calls[1].url.endsWith("/comments/comment%2F1/attachment/"));
});
