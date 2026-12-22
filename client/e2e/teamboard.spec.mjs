import { pickDate } from "./pick-date.mjs";
import { expect, test } from "@playwright/test";

test("signed-out visitors are redirected from protected pages and can reach account recovery", async ({ page }) => {
  await page.goto("/dashboard/security");
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password/);
  await expect(page.getByRole("textbox", { name: "Email address" })).toBeVisible();
});

test("sign in, create workspace, project and task, then discuss the task", async ({ page }) => {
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
  for (const name of ["To Do", "In Progress", "In Review", "Done", "Backlog"]) {
    await addList.click();
    const field = listDialog.getByLabel("List name");
    if (name === "Backlog") await field.fill(name);
    else await listDialog.getByRole("button", { name, exact: true }).click();
    await expect(field).toHaveValue(name);
    await listDialog.getByRole("button", { name: "Create list" }).click();
    await expect(page.getByRole("button", { name: `Edit list ${name}`, exact: true })).toBeVisible();
  }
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
  const position = page.getByRole("dialog", { name: "Reorder list" });
  await position.getByLabel("List position").selectOption({ index: 2 });
  await position.getByRole("button", { name: "Save changes" }).click();
  await expect(order.nth(2)).toHaveText("Planning");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await expect(order).toHaveText(["To Do", "In Progress", "Planning", "In Review", "Done"]);
  await page.getByRole("button", { name: "New task", exact: true }).filter({ visible: true }).first().click();
  const taskDialog = page.getByRole("dialog", { name: "New task" });
  await expect(taskDialog.getByLabel("Board list", { exact: true }).locator("option:checked")).toHaveText("To Do");
  await taskDialog.getByRole("textbox").first().fill("Browser test task");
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
  await drawer.getByLabel("Attach file").setInputFiles({
    name: "invalid.exe", mimeType: "application/octet-stream", buffer: Buffer.from("invalid"),
  });
  await drawer.getByRole("button", { name: "Post comment" }).click();
  await expect(drawer.getByRole("alert")).toContainText("Upload a valid");
  await drawer.getByRole("button", { name: "Remove invalid.exe" }).click();
  await drawer.getByRole("textbox", { name: "Write a comment" }).fill("Browser test comment");
  await drawer.getByRole("button", { name: "Post comment" }).click();
  await expect(drawer.getByText("Browser test comment", { exact: true })).toBeVisible();
  await drawer.getByRole("button", { name: "Reply", exact: true }).click();
  await drawer.getByRole("textbox", { name: "Write a comment" }).fill("Browser test reply");
  await drawer.getByRole("button", { name: "Post comment" }).click();
  await expect(drawer.getByText("Browser test reply", { exact: true })).toBeVisible();
  const parent = drawer.getByRole("article").filter({ has: page.locator("p").filter({ hasText: "Browser test comment" }) });
  await drawer.getByRole("button", { name: /^Reply to / }).click();
  await expect(parent).toBeInViewport();
  await expect(parent).not.toBeFocused();
  await parent.getByRole("button", { name: /Comment actions for/ }).click();
  await drawer.getByRole("button", { name: "Delete comment", exact: true }).click();
  await page.getByRole("dialog", { name: "Delete this comment?" }).getByRole("button", { name: "Delete comment", exact: true }).click();
  await expect(drawer.getByRole("heading", { name: "Comments 1", exact: true })).toBeVisible();
  await expect(drawer.getByText("Browser test comment", { exact: true })).toHaveCount(0);
  await expect(drawer.getByText("Browser test reply", { exact: true })).toBeVisible();

  await expect(drawer.getByRole("heading", { name: "Details", exact: true })).toBeVisible();
  await drawer.getByLabel("Board list", { exact: true }).selectOption({ label: "Done" });
  await drawer.getByRole("button", { name: "Save changes" }).click();
  await drawer.getByRole("button", { name: "Back to tasks" }).click();
  const completedTitle = page.getByRole("button", { name: "Browser test task", exact: true });
  await expect(completedTitle.locator("span")).toHaveCSS("text-decoration-line", "line-through");
  await completedTitle.click();
  await expect(drawer.getByRole("heading", { name: "Details", exact: true })).toBeVisible();
  await drawer.getByLabel("Board list", { exact: true }).selectOption({ label: "To Do" });
  await drawer.getByRole("button", { name: "Save changes" }).click();
  await drawer.getByRole("button", { name: "Back to tasks" }).click();
  await expect(page.getByRole("button", { name: "Browser test task", exact: true }).locator("span"))
    .toHaveCSS("text-decoration-line", "none");

  await page.getByRole("button", { name: "Actions for Browser test task" }).click();
  await page.getByRole("menuitem", { name: "Move task" }).click();
  const moveDialog = page.getByRole("dialog", { name: "Move task" });
  await moveDialog.getByRole("radio", { name: /^In Progress/ }).check();
  await moveDialog.getByRole("button", { name: "Move task", exact: true }).click();
  const moved = page.getByText("Moved Browser test task to In Progress", { exact: true });
  await expect(moved).toBeVisible();
  await expect(moved).toHaveCount(0, { timeout: 7000 });
  const timeline = /\/calendar\/timeline\/\?/;
  await page.route(timeline, (route) => route.abort());
  await page.getByRole("navigation", { name: "Project navigation" })
    .getByRole("link", { name: "Calendar" }).click();
  const calendar = page.getByRole("region", { name: "Calendar", exact: true });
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
  await reports.getByLabel("Group by").selectOption("week");
  await expect(reports.getByRole("group", { name: "Created and completed tasks by date" })).toBeVisible();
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
