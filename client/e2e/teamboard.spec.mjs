import { pickDate } from "./pick-date.mjs";
import { expect, test } from "@playwright/test";

test("signed-out visitors are redirected from protected pages and can reach account recovery", async ({ page }) => {
  await page.goto("/dashboard/security");
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password/);
  await expect(page.getByRole("textbox", { name: "Email address" })).toBeVisible();
});

test("collaborators and followers see a shared task in their personal dashboard", async ({ page, browser, baseURL }) => {
  test.setTimeout(100_000);
  const taskName = "Shared review " + Date.now();
  async function signIn(target, role) {
    await target.goto("/login");
    await target.getByLabel("Email address").fill("browser-" + role + "@example.com");
    await target.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD);
    await target.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(target).toHaveURL(/dashboard/);
  }
  await signIn(page, "quality");
  await page.goto("/dashboard/workspaces/uiquality/projects");
  await page.getByRole("link", { name: /UI quality project/ }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "New task", exact: true }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New task" });
  const today = new Date().toISOString().slice(0, 10);
  await expect(dialog.getByLabel("Start date")).toHaveValue(today);
  await dialog.getByLabel("Title", { exact: true }).fill(taskName);
  await dialog.getByRole("button", { name: /^Assignee:/ }).click();
  await dialog.getByRole("button", { name: /Assign to me/ }).click();
  await dialog.getByText("Collaborators", { exact: false }).click();
  await dialog.getByRole("checkbox", { name: "browser-collaborator@example.com" }).check();
  const created = page.waitForResponse(r => r.url().endsWith("/tasks/") && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Create task" }).click();
  const task = await (await created).json();
  expect(task.start_date).toBe(today);
  expect(task.collaborators).toHaveLength(1);
  const taskUrl = page.url().split("?")[0] + "?task=" + task.id;
  for (const role of ["collaborator", "follower"]) {
    const context = await browser.newContext({ baseURL, storageState: await page.context().storageState().then(state => ({
      cookies: state.cookies.filter(cookie => cookie.name === "teamboard-locale"), origins: [],
    })) });
    try {
      const target = await context.newPage();
      await signIn(target, role);
      await target.goto(taskUrl);
      const drawer = target.getByRole("dialog", { name: "Task", exact: true });
      await expect(drawer.getByRole("heading", { name: taskName })).toBeVisible();
      if (role === "follower") {
        await drawer.getByRole("button", { name: "Follow task", exact: true }).click();
        await expect(drawer.getByRole("button", { name: "Unfollow task" })).toBeVisible();
      } else {
        await expect(drawer.getByRole("button", { name: "Follow task", exact: true })).toHaveCount(0);
      }
      await target.goto("/dashboard/workspaces/uiquality/dashboard");
      await expect(target.getByText(taskName, { exact: true }).first()).toBeVisible();
      if (role === "follower") {
        await target.goto(taskUrl);
        await target.getByRole("button", { name: "Unfollow task" }).click();
        await expect(target.getByRole("button", { name: "Follow task", exact: true })).toBeVisible();
      }
    } finally {
      await context.close();
    }
  }
});

test("sign in, create workspace, project and task, then discuss the task", async ({ page }, info) => {
  test.setTimeout(180_000);
  const suffix = Date.now();
  const workspace = `E2E workspace ${suffix}`;
  const project = `E2E project ${suffix}`;
  await page.goto("/login");
  await page.getByLabel("Email address").fill("browser-test@example.com");
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto("/dashboard/workspaces");
  await page.getByRole("button", { name: "Create workspace", exact: true }).click();
  const workspaceDialog = page.getByRole("dialog");
  await workspaceDialog.getByRole("textbox").fill(workspace);
  const workspaceCreated = page.waitForResponse((response) =>
    response.request().method() === "POST" &&
    response.url().endsWith("/api/v1/workspaces/") && response.status() === 201);
  await workspaceDialog.getByRole("button", { name: "Create workspace", exact: true }).click();
  const createdWorkspace = await (await workspaceCreated).json();
  await page.goto(`/dashboard/workspaces/${createdWorkspace.slug}/projects`);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  const projectDialog = page.getByRole("dialog", { name: "New project" });
  await projectDialog.getByRole("textbox").first().fill(project);
  await projectDialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: new RegExp(project) }).filter({ visible: true }).first().click();
  await expect(page.getByRole("heading", { name: "Create your first list" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New task", exact: true })).toHaveCount(0);
  const addList = page.getByRole("button", { name: "Add list", exact: true });
  const listDialog = page.getByRole("dialog", { name: "Add list" });
  await addList.click();
  await expect(listDialog.getByRole("radio", { name: "Custom" })).toBeChecked();
  await listDialog.getByRole("radio", { name: "Days of the week" }).check();
  await expect(listDialog.getByLabel("List name")).toHaveCount(0);
  await expect(listDialog.getByRole("listitem")).toHaveText(["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
  await expect(listDialog.getByRole("button", { name: "Create 7 lists" })).toBeEnabled();
  await listDialog.getByRole("radio", { name: "Workflow" }).check();
  await listDialog.getByRole("button", { name: "Create 4 lists" }).click();
  for (const name of ["To Do", "In Progress", "In Review", "Done"]) {
    await expect(page.getByRole("button", { name: `Edit list ${name}`, exact: true })).toBeVisible();
  }
  await addList.click();
  await expect(listDialog.getByRole("radio", { name: "Custom" })).toBeChecked();
  await listDialog.getByLabel("List name").fill("Backlog");
  await listDialog.getByRole("button", { name: "Create list" }).click();
  await page.getByRole("button", { name: "Edit list Backlog" }).click();
  const editor = page.getByRole("dialog", { name: "Edit list" });
  await editor.getByLabel("List name").fill("Planning");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("button", { name: "Edit list Planning" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Edit list Planning" })).toBeVisible();
  const grip = (name) => page.getByRole("button", { name: "Reorder list " + name, exact: true });
  const order = page.locator("section[data-board-list] header button[aria-label^='Edit list ']");
  await grip("In Progress").dragTo(grip("To Do"));
  await expect(order.first()).toHaveText("In Progress");
  await page.reload();
  await expect(order.first()).toHaveText("In Progress");
  await page.setViewportSize({ width: 390, height: 844 });
  await grip("To Do").dragTo(grip("In Progress"));
  await expect(order.first()).toHaveText("To Do");
  await grip("Planning").press("Enter");
  const position = page.getByRole("dialog", { name: "Edit list" });
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel("List name")).toHaveValue("Planning");
  await expect(editor.getByRole("button", { name: "Delete list" })).toBeVisible();
  await expect(editor.getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.keyboard.press("Escape");
  await grip("Planning").press("Enter");
  await position.getByLabel("List name").fill("Updated planning");
  const destinations = position.getByLabel("List position");
  await expect(destinations.locator("option")).toHaveText(["First list", "Second list", "Third list", "Fourth list", "Fifth list"]);
  await destinations.selectOption({ label: "Third list" });
  await position.getByRole("button", { name: "Save changes" }).click();
  await expect(order.nth(2)).toHaveText("Updated planning");
  await grip("Updated planning").click();
  await position.getByLabel("List name").fill("Planning");
  await position.getByRole("button", { name: "Save changes" }).click();
  await expect(order.nth(2)).toHaveText("Planning");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await expect(order).toHaveText(["To Do", "In Progress", "Planning", "In Review", "Done"]);
  await page.getByRole("button", { name: "New task", exact: true }).filter({ visible: true }).first().click();
  const taskDialog = page.getByRole("dialog", { name: "New task" });
  await expect(taskDialog.getByLabel("Board list", { exact: true }).locator("option:checked")).toHaveText("To Do");
  await taskDialog.getByRole("textbox").first().fill("Browser test task");
  const start = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  await pickDate(page, taskDialog.getByLabel("Start date"), start);
  await pickDate(page, taskDialog.getByLabel("Due date"), new Date().toISOString().slice(0, 10));
  await taskDialog.getByRole("button", { name: "Create task" }).click();
  await expect(taskDialog.getByRole("alert")).toContainText("Assignee is required");
  await taskDialog.getByRole("button", { name: /^Assignee:/ }).click();
  await taskDialog.getByRole("button", { name: /Assign to me/ }).click();
  await taskDialog.getByRole("button", { name: "Create task" }).click();
  await page.getByRole("button", {name: /^Filter by assignee:/}).click();
  const assigneeFilter = page.getByRole("dialog", {name: "Assignee", exact: true});
  await expect(assigneeFilter.getByRole("button", {name: "Me", exact: true})).toHaveCount(1);
  await expect(assigneeFilter.getByRole("button", {name: /browser-test@example.com|Unassigned/})).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Browser test task", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Task", exact: true });
  await expect(drawer.getByRole("heading", { name: "Comments 0" })).toBeVisible();
  await expect(drawer.getByLabel("Start date")).toHaveValue(start);
  const taskFiles = drawer.getByLabel("Task files", { exact: true });
  await expect(taskFiles).toBeEnabled();
  await taskFiles.setInputFiles([
    { name: "brief.txt", mimeType: "text/plain", buffer: Buffer.from("Project brief") },
    { name: "costs.csv", mimeType: "text/csv", buffer: Buffer.from("a,b") },
  ]);
  const brief = drawer.getByRole("button", { name: "Download brief.txt" });
  await expect(brief).toBeVisible();
  const fileDownload = page.waitForEvent("download");
  await brief.click();
  expect((await fileDownload).suggestedFilename()).toBe("brief.txt");
  await drawer.getByRole("button", { name: "Remove costs.csv" }).click();
  await drawer.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(drawer.getByRole("button", { name: "Download costs.csv" })).toHaveCount(0);
  await expect(drawer.getByRole("progressbar")).toHaveCount(0);
  expect(await drawer.locator("[data-comment-thread]").evaluate(thread => {
    const activity = thread.parentElement;
    return getComputedStyle(activity).overflowY === "auto"
      && getComputedStyle(thread.querySelector("[aria-busy]")).overflowY === "visible"
      && activity.contains(thread.parentElement.querySelector("ul"));
  })).toBe(true);
  await drawer.getByLabel("Attach file").setInputFiles({
    name: "invalid.exe", mimeType: "application/octet-stream", buffer: Buffer.from("invalid"),
  });
  await drawer.getByRole("button", { name: "Post comment" }).click();
  await expect(drawer.getByRole("alert")).toContainText("Upload a valid");
  await drawer.getByRole("button", { name: "Remove invalid.exe" }).click();
  await drawer.getByRole("textbox", { name: "Write a comment" }).fill("Browser test comment");
  const comment = drawer.getByRole("textbox", { name: "Write a comment" });
  await comment.evaluate(editor => editor.setSelectionRange(8, 12));
  await drawer.locator("[data-comment-thread]").getByRole("button", { name: "Add emoji" }).click();
  const emoji = page.getByRole("dialog", { name: "Add emoji" });
  await emoji.getByRole("button", { name: "😀" }).click();
  await expect(emoji).toBeVisible();
  await emoji.getByRole("button", { name: "🎉" }).click();
  await expect(comment).toHaveValue("Browser 😀🎉 comment");
  await page.keyboard.press("Escape");
  await expect(emoji).toBeHidden();
  await expect(comment).toBeFocused();
  await expect(comment).toHaveJSProperty("selectionStart", "Browser 😀🎉".length);
  await comment.fill("Browser test comment");
  await drawer.getByRole("button", { name: "Post comment" }).click();
  await expect(drawer.getByText("Browser test comment", { exact: true })).toBeVisible();
  await drawer.getByRole("button", { name: "Reply", exact: true }).click();
  const reply = ["Browser test reply", ...Array.from({ length: 40 }, (_, i) => `Line ${i + 1}`)].join("\n");
  await drawer.getByRole("textbox", { name: "Write a comment" }).fill(reply);
  await drawer.getByRole("button", { name: "Post comment" }).click();
  await expect(drawer.getByText(reply, { exact: true })).toBeVisible();
  const parent = drawer.getByRole("article").filter({ has: page.locator("p").filter({ hasText: "Browser test comment" }) });
  await drawer.getByRole("button", { name: /^Reply to / }).click();
  await expect(parent).toBeInViewport();
  await expect(parent).not.toBeFocused();
  await parent.getByRole("button", { name: /Comment actions for/ }).click();
  await drawer.getByRole("button", { name: "Delete comment", exact: true }).click();
  await page.getByRole("dialog", { name: "Delete this comment?" }).getByRole("button", { name: "Delete comment", exact: true }).click();
  await expect(drawer.getByRole("heading", { name: "Comments 1", exact: true })).toBeVisible();
  await expect(drawer.getByText("Browser test comment", { exact: true })).toHaveCount(0);
  await expect(drawer.getByText(reply, { exact: true })).toBeVisible();
  const activity = drawer.locator("[data-comment-thread]").locator("..");
  const checklistHeading = drawer.getByRole("heading", { name: "Checklist" });
  await activity.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect(checklistHeading).not.toBeInViewport();
  await expect(drawer.getByRole("button", { name: "Post comment" })).toBeInViewport();
  await activity.evaluate(node => { node.scrollTop = 0; });
  await expect(checklistHeading).toBeInViewport();

  await expect(drawer.getByRole("heading", { name: "Details", exact: true })).toBeVisible();
  await drawer.getByRole("textbox", { name: "Add an item" }).fill("Check layout");
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await drawer.getByRole("checkbox", { name: "Check layout" }).check();
  await expect(drawer.getByRole("progressbar")).toHaveAttribute("value", "1");
  await drawer.getByRole("button", { name: /Edit item.*Check layout/ }).click();
  await drawer.getByRole("textbox", { name: "Edit item" }).fill("Check mobile layout");
  await drawer.getByRole("textbox", { name: "Edit item" }).press("Enter");
  await expect(drawer.getByRole("checkbox", { name: "Check mobile layout" })).toBeChecked();
  await expect(brief).toBeVisible();
  await drawer.getByLabel("Board list", { exact: true }).selectOption({ label: "Done" });
  await drawer.getByRole("button", { name: "Save changes" }).click();
  await drawer.getByRole("button", { name: "Back to tasks" }).click();
  const completedTitle = page.getByRole("button", { name: "Browser test task", exact: true });
  await expect(completedTitle.locator("span")).toHaveCSS("text-decoration-line", "none");
  const checkbox = page.getByRole("checkbox", { name: "Complete task Browser test task" });
  const taskCard = page.locator("article[data-task-id]").filter({ has: completedTitle });
  await expect(taskCard.getByLabel("Checklist")).toHaveCount(0);
  expect(await taskCard.evaluate(node => {
    const [header, title, footer] = node.children;
    return header.lastElementChild.matches("input[type=checkbox]")
      && title.matches("button")
      && footer.firstElementChild.hasAttribute("title")
      && footer.lastElementChild.hasAttribute("data-task-actions");
  })).toBe(true);
  const taskReads = [];
  const onRead = request => {
    if (request.method() === "GET" && request.url().includes("/tasks/")) taskReads.push(request.url());
  };
  await taskCard.evaluate(el => { el.dataset.stable = "yes"; });
  page.on("request", onRead);
  await checkbox.click();
  await expect(checkbox).toBeChecked();
  await expect(checkbox).toBeEnabled();
  await expect(taskCard).toHaveAttribute("data-stable", "yes");
  expect(taskReads).toEqual([]);
  page.off("request", onRead);
  await expect(completedTitle.locator("span")).toHaveCSS("text-decoration-line", "line-through");
  await completedTitle.click();
  await expect(drawer.getByRole("heading", { name: "Details", exact: true })).toBeVisible();
  await expect(drawer.getByRole("checkbox", { name: "Check mobile layout" })).toBeChecked();
  await drawer.getByRole("button", { name: /Delete item.*Check mobile layout/ }).click();
  await expect(drawer.getByRole("checkbox", { name: "Check mobile layout" })).toHaveCount(0);
  for (const name of ["Review", "Publish"]) {
    await drawer.getByRole("textbox", { name: "Add an item" }).fill(name);
    await drawer.getByRole("button", { name: "Add", exact: true }).click();
    await expect(drawer.getByRole("checkbox", { name, exact: true })).toBeVisible();
  }
  await drawer.getByRole("checkbox", { name: "Review", exact: true }).check();
  await expect(drawer.getByRole("progressbar")).toHaveAttribute("value", "1");
  await drawer.getByLabel("Board list", { exact: true }).selectOption({ label: "To Do" });
  await drawer.getByRole("button", { name: "Save changes" }).click();
  await drawer.getByRole("button", { name: "Back to tasks" }).click();
  await expect(checkbox).toBeChecked();
  await checkbox.click();
  await expect(checkbox).toBeEnabled();
  await expect(page.getByRole("button", { name: "Browser test task", exact: true }).locator("span"))
    .toHaveCSS("text-decoration-line", "none");

  const tasksUrl = page.url().split("?")[0];
  await page.goto(tasksUrl + "?view=list");
  const row = page.getByRole("row").filter({ hasText: "Browser test task" });
  const ordering = page.getByRole("combobox", { name: "Sort by" });
  await expect(ordering).toHaveValue("position");
  await ordering.selectOption("title");
  await expect(page).toHaveURL(/ordering=title/);
  await expect(page.getByRole("columnheader", { name: /TASK/ })).toHaveAttribute("aria-sort", "ascending");
  const toggle = row.getByRole("checkbox");
  await expect(toggle).toBeEnabled();
  await expect(toggle).toBeVisible();
  await row.evaluate(el => { el.dataset.stable = "yes"; });
  await page.route(/\/tasks\/[\w-]+\/$/, route => route.request().method() === "PATCH"
    ? route.fulfill({ status: 403, json: { detail: "Unable to save task." } })
    : route.continue(), { times: 1 });
  await toggle.click();
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  await expect(row).toHaveAttribute("data-stable", "yes");
  await expect(row.getByText("Open", { exact: true })).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toBeEnabled();
  await expect(toggle).toBeChecked();
  await expect(row.getByText("Completed", { exact: true })).toHaveCount(0);
  await expect(row).toHaveAttribute("data-stable", "yes");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(checkbox).toBeChecked();
  await expect(page.locator("article").filter({ has: checkbox }).getByText("Completed", { exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(tasksUrl + "?status=done");
  await expect(checkbox).toBeChecked();
  await checkbox.click();
  await expect(checkbox).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "No tasks match your filters" })).toBeVisible();
  await page.goto(tasksUrl);
  await expect(checkbox).not.toBeChecked();

  await page.getByRole("button", { name: "Actions for Browser test task" }).click();
  await page.getByRole("menuitem", { name: "Move task" }).click();
  const moveDialog = page.getByRole("dialog", { name: "Move task" });
  await moveDialog.getByRole("radio", { name: /^In Progress/ }).check();
  await moveDialog.getByRole("button", { name: "Move task", exact: true }).click();
  const moved = page.getByText("Moved Browser test task to In Progress", { exact: true });
  await expect(moved).toBeVisible();
  const column = name => page.locator("section[data-board-list]").filter({
    has: page.getByRole("button", { name: "Edit list " + name, exact: true }),
  });
  const card = page.locator("article[data-task-id]").filter({ hasText: "Browser test task" });
  await expect(card).toHaveAttribute("draggable", "true");
  const board = column("In Progress").locator("..");
  await board.evaluate(el => { el.dataset.stable = "yes"; });
  const reads = [];
  const recordRead = request => {
    if (request.method() === "GET" && request.url().includes("/tasks/")) reads.push(request.url());
  };
  page.on("request", recordRead);
  await card.dragTo(column("Planning"));
  await expect(column("Planning").locator("article[data-task-id]")).toContainText("Browser test task");
  await expect(card).toHaveAttribute("draggable", "true");
  await expect(board).toHaveAttribute("data-stable", "yes");
  expect(reads.length).toBe(2);
  expect(reads.every(url => new URL(url).searchParams.has("board_list"))).toBe(true);
  page.off("request", recordRead);
  await card.dragTo(column("In Progress"));
  await expect(column("In Progress").locator("article[data-task-id]")).toContainText("Browser test task");
  await expect(card).toHaveAttribute("draggable", "true");
  await expect(moved).toHaveCount(0, { timeout: 7000 });
  await addList.click();
  await listDialog.getByRole("radio", { name: "Days of the week" }).check();
  await listDialog.getByRole("button", { name: "Create 7 lists" }).click();
  await expect(order).toHaveText([
    "To Do", "In Progress", "Planning", "In Review", "Done",
    "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
  ]);
  const timeline = /\/calendar\/timeline\/\?/;
  await page.route(timeline, (route) => route.abort());
  await page.getByRole("navigation", { name: "Project navigation" })
    .getByRole("link", { name: "Calendar" }).click();
  const calendar = page.getByRole("region", { name: "Calendar", exact: true });
  await expect(calendar.getByTitle("UTC").locator("time")).toHaveText(/^\d{2}:\d{2}$/);
  const agenda = calendar.getByRole("region", { name: "Day agenda" });
  await expect(calendar.getByRole("alert")).toBeVisible();
  await page.unroute(timeline);
  await calendar.getByRole("button", { name: "Try again" }).click();
  await expect(agenda.getByRole("link", { name: "Browser test task" }))
    .toHaveAttribute("href", /\/tasks\?task=/);
  await calendar.getByLabel("Show").selectOption("event");
  await expect(agenda.getByText("No items for this day")).toBeVisible();
  await calendar.getByRole("button", { name: "New event" }).click();
  const event = page.getByRole("dialog", { name: "New event" });
  await event.getByLabel("Title").fill("Calendar review");
  await event.getByLabel("Type").selectOption("meeting");
  const starts = await event.getByLabel("Starts at (UTC)").boundingBox();
  const ends = await event.getByLabel("Ends at (UTC)").boundingBox();
  expect(ends.x - (starts.x + starts.width)).toBeGreaterThanOrEqual(8);
  await event.getByLabel("All day").check();
  await event.getByRole("button", { name: "Save event" }).click();
  await expect(agenda.getByRole("button", { name: "Calendar review", exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("navigation", { name: "Dashboard" })
    .getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL(`/dashboard/workspaces/${createdWorkspace.slug}/calendar`);
  await calendar.getByRole("button", { name: "New event" }).click();
  const workspaceEvent = page.getByRole("dialog", { name: "New event" });
  await workspaceEvent.getByLabel("Project").selectOption({ label: project });
  await workspaceEvent.getByLabel("Title").fill("Workspace calendar review");
  await pickDate(page, workspaceEvent.getByLabel("Ends at (UTC)"),
    await workspaceEvent.getByLabel("Starts at (UTC)").inputValue(),
  );
  await workspaceEvent.getByRole("button", { name: "Save event" }).click();
  await expect(workspaceEvent.getByRole("alert")).toContainText("end after the start");
  await workspaceEvent.getByLabel("All day").check();
  await workspaceEvent.getByRole("button", { name: "Save event" }).click();
  await expect(agenda.getByRole("button", { name: "Workspace calendar review" })).toBeVisible();
  await agenda.getByRole("button", { name: "Calendar review", exact: true }).click();
  const readOnlyEvent = page.getByRole("dialog", { name: "Calendar review", exact: true });
  await expect(readOnlyEvent.getByText(/All day/)).toBeVisible();
  await readOnlyEvent.getByRole("link", { name: "Open project calendar" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/calendar$/);

  await calendar.getByRole("button", { name: "Next month" }).click();
  await expect(agenda.getByText("No items for this day")).toBeVisible();
  await calendar.getByRole("button", { name: "Today" }).click();
  await agenda.getByRole("button", { name: "Calendar review", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit event" });
  await edit.getByLabel("Title").fill("Updated calendar review");
  await edit.getByRole("button", { name: "Save event" }).click();
  await agenda.getByRole("button", { name: "Updated calendar review" }).click();
  await edit.getByRole("button", { name: "Delete event" }).click();
  await page.getByRole("dialog", { name: "Delete event?" })
    .getByRole("button", { name: "Delete event" }).click();
  await expect(agenda.getByRole("button", { name: "Updated calendar review" })).toHaveCount(0);
  await expect(agenda.getByRole("link", { name: "Browser test task" })).toBeVisible();

  await page.setViewportSize({ width: 1440, height: 900 });
  const projectTabs = page.getByRole("navigation", { name: "Project navigation" });
  const tabs = await projectTabs.getByRole("link").allTextContents();
  expect(tabs.slice(tabs.indexOf("Chat"), tabs.indexOf("Chat") + 3)).toEqual(["Chat", "Gantt", "Reports"]);
  await projectTabs.getByRole("link", { name: "Gantt" }).click();
  await expect(page.getByRole("heading", { name: "Gantt chart" })).toBeVisible();
  const chart = page.getByRole("region", { name: "Gantt chart" }).filter({ has: page.locator("time") });
  await expect(chart.getByRole("link")).toHaveCount(1);
  const showList = page.getByRole("button", { name: "Task list", exact: true });
  await expect(showList).toHaveAttribute("aria-pressed", "false");
  await showList.click();
  await expect(chart.getByRole("link")).toHaveCount(2);
  await showList.click();
  await expect(chart.getByRole("link")).toHaveCount(1);
  const progressBar = chart.locator('[data-checklist="true"]');
  await expect(progressBar).toContainText("50%");
  await expect(progressBar).toHaveCSS("--completion", "50%");
  await expect(chart.locator('[data-current="true"]')).toHaveCount(1);
  await expect(page.getByRole("listitem").filter({ hasText: "Single date" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Completed" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Open" })).toBeVisible();
  await expect(chart.getByRole("link", { name: /Browser test task.*Start date.*Due date/ })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => chart.locator('time[aria-current="date"]').evaluate(day => {
    const center = day.getBoundingClientRect();
    return document.elementFromPoint(center.x + center.width / 2, center.y + center.height / 2)?.closest("time") === day;
  })).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(chart.locator("time")).toHaveCount(7);
  await expect(page.getByRole("button", { name: /Unscheduled/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(page.getByText("No tasks in this period")).toBeVisible();
  await page.getByRole("button", { name: "Today" }).click();
  await chart.getByRole("link", { name: /Browser test task.*Start date.*Due date/ }).click();
  await expect(drawer.getByRole("heading", { name: "Details" })).toBeVisible();
  await drawer.getByRole("button", { name: "Back to tasks" }).click();
  await page.getByRole("button", { name: "New task", exact: true }).filter({ visible: true }).first().click();
  await taskDialog.getByLabel("Title", { exact: true }).fill("Dependency review");
  await taskDialog.getByRole("button", { name: /^Assignee:/ }).click();
  await taskDialog.getByRole("button", { name: /Assign to me/ }).click();
  await taskDialog.getByText("Dependencies · 0").click();
  await expect(taskDialog.getByRole("combobox", { name: "Dependency type" })).toHaveValue("FS");
  const dependencySearch = taskDialog.getByRole("searchbox", { name: "Search tasks" });
  await dependencySearch.fill("no matching task");
  await expect(taskDialog.getByText("No matching tasks")).toBeVisible();
  await dependencySearch.fill("Browser test");
  await expect(taskDialog.getByRole("radio", { name: "Browser test task" })).toBeChecked();
  await taskDialog.getByRole("button", { name: "Add dependency" }).click();
  await taskDialog.getByRole("button", { name: "Create task" }).click();
  await expect(taskDialog).toBeHidden();
  await completedTitle.click();
  await drawer.getByText("Dependencies · 1").click();
  const kind = drawer.getByRole("combobox", { name: "Dependency type · Dependency review" });
  await expect(kind).toHaveValue("FS");
  await kind.selectOption("SS");
  await drawer.getByRole("button", { name: "Save changes" }).click();
  await expect(drawer.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await drawer.getByRole("button", { name: "Back to tasks" }).click();
  await projectTabs.getByRole("link", { name: "Gantt" }).click();
  await expect(chart.locator("path[data-kind=SS]")).toHaveCount(1);
  await expect(chart.locator("path[data-kind=SS]")).toHaveAttribute("marker-end", /url/);
  await showList.click();
  await page.screenshot({ path: info.outputPath("gantt.png") });
  await page.setViewportSize({ width: 402, height: 874 });
  await expect(chart.getByRole("link", { name: /Dependency review/ }).first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("gantt-mobile.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  const historyEndpoint = /\/reports\/history\/\?/;
  await page.route(historyEndpoint, (route) => route.abort());
  await page.getByRole("navigation", { name: "Project navigation" })
    .getByRole("link", { name: "Reports" }).click();
  const reports = page.getByRole("region", { name: "Reports", exact: true });
  await expect(reports.getByRole("alert")).toBeVisible();
  await page.unroute(historyEndpoint);
  await reports.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(reports.getByRole("region", { name: "Current overview" })).toBeVisible();
  await expect(reports.getByRole("region", { name: "Member workload" }).getByText("Unassigned")).toHaveCount(0);
  const boardLists = reports.getByRole("region", { name: "Board lists" });
  await expect(boardLists.getByRole("progressbar")).toHaveCount(12);
  await expect(boardLists.getByText("0 of 0 completed").first()).toBeVisible();
  await expect(boardLists.getByRole("progressbar", { name: "Planning" })).toHaveAttribute("max", "1");
  await page.route(historyEndpoint, async route => {
    const response = await route.fetch();
    const history = await response.json();
    history.results = history.results.slice(0, 3).map((row, index) => ({
      ...row, created: index === 0 ? 0 : 2, completed: index === 2 ? 0 : 3,
    }));
    await route.fulfill({ response, json: history });
  }, { times: 1 });
  await reports.getByLabel("Group by").selectOption("week");
  const historyChart = reports.getByRole("group", { name: "Created and completed tasks by date" });
  await expect(historyChart.getByRole("button")).toHaveCount(3);
  const alignment = await historyChart.getByRole("button").evaluateAll(columns => columns.map(column => {
    const bars = [...column.querySelectorAll("span")].map(bar => bar.getBoundingClientRect());
    const date = column.querySelector("small").getBoundingClientRect();
    const center = (Math.min(...bars.map(bar => bar.left)) + Math.max(...bars.map(bar => bar.right))) / 2;
    return [bars.length, Math.abs(center - date.left - date.width / 2)];
  }));
  expect(alignment.map(([count]) => count)).toEqual([1, 2, 1]);
  for (const [, offset] of alignment) expect(offset).toBeLessThan(1);
  await historyChart.getByRole("button").first().click();
  await expect(historyChart.getByRole("button").first()).toHaveAttribute("aria-pressed", "true");
  await boardLists.screenshot({ path: info.outputPath("board-lists.png") });
  const downloaded = page.waitForEvent("download");
  await reports.getByRole("button", { name: "Export CSV" }).click();
  expect((await downloaded).suggestedFilename()).toBe("task-report.csv");
  const reportFilters = reports.getByRole("region", { name: "Report filters" });
  await reportFilters.getByRole("combobox", { name: "Assignee", exact: true }).selectOption("me");
  await reportFilters.getByRole("combobox", { name: "Status", exact: true }).selectOption("done");
  await reportFilters.getByRole("button", { name: "Apply filters" }).click();
  await expect(reports.getByText("No tasks match these filters")).toBeVisible();
  await pickDate(page, reportFilters.getByLabel("Start date"), "2026-12-31");
  await pickDate(page, reportFilters.getByLabel("End date"), "2026-01-01");
  await reportFilters.getByRole("button", { name: "Apply filters" }).click();
  await expect(reportFilters.getByRole("alert")).toContainText("ordered date range");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("navigation", { name: "Project navigation" }).getByRole("link", { name: "Reports" }).click();
  await page.goto(`/dashboard/workspaces/${createdWorkspace.slug}/reports`);
  await expect(reports.getByRole("region", { name: "Project comparison" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Dashboard", exact: true }).getByRole("link")).toHaveCount(5);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  const projectReport = await page.getByRole("region", { name: "Project comparison" })
    .getByRole("link", { name: project }).getAttribute("href");
  await page.goto(projectReport.replace(/reports$/, "chat"));
  const chat = page.getByRole("region", { name: "Project chat", exact: true });
  await expect(chat.getByRole("heading", { name: "Start the conversation" })).toBeVisible();
  await chat.getByRole("textbox", { name: "Write a message" }).fill("Browser chat message");
  await chat.getByRole("button", { name: "Add emoji" }).click();
  await page.getByRole("dialog", { name: "Add emoji" }).getByRole("button", { name: "🎉" }).click();
  await emoji.getByRole("button", { name: "Close" }).click();
  await expect(chat.getByRole("textbox", { name: "Write a message" })).toHaveValue("Browser chat message🎉");
  await chat.getByRole("textbox", { name: "Write a message" }).fill("Browser chat message");
  await chat.getByRole("button", { name: "Send message", exact: true }).click();
  const message = chat.getByRole("article").filter({ has: page.getByText("Browser chat message", { exact: true }) });
  await expect(message).toBeVisible();
  await message.getByRole("button", { name: "Edit", exact: true }).click();
  const editMessage = page.getByRole("dialog", { name: "Edit message" });
  await editMessage.getByRole("textbox", { name: "Message" }).fill("Edited browser chat");
  await editMessage.getByRole("button", { name: "Save message" }).click();
  const editedMessage = chat.getByRole("article").filter({ has: page.getByText("Edited browser chat", { exact: true }) });
  await expect(editedMessage).toBeVisible();
  await editedMessage.getByRole("button", { name: "Reply", exact: true }).click();
  await chat.getByRole("textbox", { name: "Write a message" }).fill("Browser chat reply");
  await chat.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(chat.getByText("Browser chat reply", { exact: true })).toBeVisible();
  await editedMessage.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog", { name: "Delete message?" }).getByRole("button", { name: "Delete message", exact: true }).click();
  await expect(chat.getByText("Message deleted", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("navigation", { name: "Dashboard", exact: true }).getByRole("link", { name: "Chats" }).click();
  await page.getByRole("complementary", { name: "Conversations" }).getByRole("button", { name: project, exact: true }).click();

  await expect(page.getByRole("region", { name: project, exact: true }).getByText("Browser chat reply", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: project, exact: true }).getByRole("article").filter({hasText: "Browser chat reply"})).toHaveCSS("flex-direction", "row-reverse");
  await page.screenshot({path: "test-results/chats-mobile.png", fullPage: true});
  await page.setViewportSize({width: 1440, height: 900});
  await page.screenshot({path: "test-results/chats-desktop.png", fullPage: true});
  const workspaceNav = page.getByRole("navigation", {name: "Workspace navigation"});
  await expect(workspaceNav).toHaveCount(0);
  const sidebar = page.getByRole("navigation", {name: "Workspace", exact: true});
  await expect(sidebar.getByRole("link", {name: "Members", exact: true})).toBeVisible();
  await sidebar.getByRole("link", {name: "Invitations", exact: true}).click();
  await expect(sidebar.getByRole("link", {name: "Invitations", exact: true})).toHaveAttribute("aria-current", "page");
  await sidebar.getByRole("link", {name: "Settings", exact: true}).click();
  await expect(page.getByRole("region", {name: "Workspace overview"}).getByRole("heading", {name: workspace})).toBeVisible();
  await page.goto(`/dashboard/workspaces/${createdWorkspace.slug}/projects`);
  await page.getByRole("button", {name: "List", exact: true}).click();
  await page.setViewportSize({width: 390, height: 844});
  const projectCard = page.getByRole("article").filter({hasText: project});
  await expect(projectCard).toBeVisible();
  const cardBox = await projectCard.boundingBox();
  await page.mouse.click(cardBox.x + 20, cardBox.y + cardBox.height - 12);
  await expect(page).toHaveURL(/\/tasks$/);

});
