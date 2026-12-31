"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import { useEffect, useState } from "react";
import {
  ApiError,
  getProjectAIMembers,
  removeProjectAIMember,
  getProjectMembers,
  removeProjectMember,
  updateProjectMemberRole,
  type PaginatedProjectAIMembers,
  type ProjectAIMembership,
  type PaginatedProjectMembers,
  type ProjectMember,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import Avatar from "@/components/ui/Avatar";
import { useWorkspace } from "../../../workspace-context";
import { useProjectContext } from "../project-context";
import { projectPermissions } from "../../project-utils";
import ProjectDialog from "../../project-dialog";
import AddMemberModal from "./add-member-modal";
import AddAIMemberModal from "./add-ai-member-modal";
import MemberActions from "./member-actions";
import styles from "../../projects.module.css";

type Action = { kind: "role" | "remove"; member: ProjectMember };

export default function ProjectMembersPage() {
  const { ui, formatDate, formatNumber } = useWorkspaceLocale();
  const joinedDate = (date: string) =>
    formatDate(date, { month: "short", day: "2-digit", year: "numeric" });
  const workspace = useWorkspace();
  const { project, updateProject, setTeam } = useProjectContext();
  const { accessToken, isLoading: isAuthLoading } = useAuth();
  const permissions = projectPermissions(workspace.role, project.role);
  const [result, setResult] = useState<PaginatedProjectMembers | null>(null);
  const [aiResult, setAiResult] = useState<PaginatedProjectAIMembers | null>(
    null,
  );
  const [aiPage, setAiPage] = useState(1);
  const [aiReload, setAiReload] = useState(0);
  const [aiLoading, setAiLoading] = useState(true);
  const [aiError, setAiError] = useState("");
  const [aiRemoving, setAiRemoving] = useState<ProjectAIMembership | null>(
    null,
  );
  const [aiRemoveBusy, setAiRemoveBusy] = useState(false);
  const [aiRemoveError, setAiRemoveError] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [addingAI, setAddingAI] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [blocked, setBlocked] = useState(false);

  const isMembersLoading = isAuthLoading || Boolean(accessToken && loading);

  const isAIMembersLoading = isAuthLoading || Boolean(accessToken && aiLoading);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!accessToken) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const data = await getProjectMembers(
          accessToken!,
          workspace.slug,
          project.id,
          page,
        );
        if (!cancelled) {
          if (page === 1) setTeam(data);
          if (!data.results.length && page > 1) setPage((value) => value - 1);
          else setResult(data);
        }
      } catch (err) {
        if (!cancelled)
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load project members.",
          );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [accessToken, isAuthLoading, workspace.slug, project.id, page, reload, setTeam]);
  useEffect(() => {
    if (isAuthLoading) return;
    if (!accessToken) return;

    let cancelled = false;

    async function loadAI() {
      setAiLoading(true);
      setAiError("");

      try {
        const data = await getProjectAIMembers(
          accessToken!,
          workspace.slug,
          project.id,
          aiPage,
        );

        if (!cancelled) {
          if (!data.results.length && aiPage > 1)
            setAiPage((value) => value - 1);
          else setAiResult(data);
        }
      } catch (err) {
        if (!cancelled) {
          setAiError(
            err instanceof Error ? err.message : "Unable to load AI members.",
          );
        }
      } finally {
        if (!cancelled) setAiLoading(false);
      }
    }

    void loadAI();

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    isAuthLoading,
    workspace.slug,
    project.id,
    aiPage,
    aiReload,
  ]);
  async function confirmAIRemoval() {
    if (!aiRemoving || !accessToken || aiRemoveBusy) return;

    setAiRemoveBusy(true);
    setAiRemoveError("");

    try {
      await removeProjectAIMember(
        accessToken,
        workspace.slug,
        project.id,
        aiRemoving.id,
      );

      setAiRemoving(null);
      setAiPage(1);
      setAiReload((value) => value + 1);
    } catch (err) {
      const fields = err instanceof ApiError ? err.errors : null;
      const message = fields
        ? [fields.detail, fields.membership_id]
            .filter(Boolean)
            .flat()
            .map((message) => ui(message))
            .join(" ")
        : "";

      setAiRemoveError(
        message ||
          (err instanceof Error ? err.message : "Unable to remove AI member."),
      );
    } finally {
      setAiRemoveBusy(false);
    }
  }
  function openAction(kind: Action["kind"], member: ProjectMember) {
    setAction({ kind, member });
    setActionError("");
    setBlocked(false);
  }
  async function confirm() {
    if (!action || !accessToken || busy) return;
    setBusy(true);
    setActionError("");
    try {
      if (action.kind === "role")
        await updateProjectMemberRole(
          accessToken,
          workspace.slug,
          project.id,
          action.member.id,
          action.member.role === "manager" ? "member" : "manager",
        );
      else
        await removeProjectMember(
          accessToken,
          workspace.slug,
          project.id,
          action.member.id,
        );
      if (action.kind === "role" && action.member.is_current_user) {
        updateProject({
          ...project,
          role: action.member.role === "manager" ? "member" : "manager",
        });
      }
      setAction(null);
      setReload((value) => value + 1);
    } catch (err) {
      const fields = err instanceof ApiError ? err.errors : null;
      const message = fields
        ? [fields.role, fields.detail].filter(Boolean).flat().join(" ")
        : "";
      const text =
        message ||
        (err instanceof Error ? err.message : "Unable to update member.");
      setActionError(text);
      if (
        err instanceof ApiError &&
        [400, 409].includes(err.status) &&
        /manager/i.test(text)
      )
        setBlocked(true);
    } finally {
      setBusy(false);
    }
  }
  const actions = (member: ProjectMember) => (
    <MemberActions
      member={member}
      canAssignManagers={permissions.canAssignManagers}
      canManage={permissions.canManage}
      onRole={() => openAction("role", member)}
      onRemove={() => openAction("remove", member)}
    />
  );
  const identity = (member: ProjectMember) => (
    <div className={styles.memberIdentity}>
      <Avatar
        className={styles.avatar}
        src={member.avatar}
        fallback={member.user_email.charAt(0).toUpperCase()}
        size={32}
      />
      <span className={styles.email}>
        {member.user_email}
        {member.is_current_user && (
          <small className={styles.you}>{ui("You")}</small>
        )}
      </span>
    </div>
  );
  return (
    <div className={styles.overview}>
      <header className={styles.sectionHeader}>
        <div>
          <h2>{ui("Members")}</h2>
          <p className={styles.muted}>
            {ui("People who can work on this project.")}
          </p>
        </div>
        {permissions.canManage && (
          <button
            className={styles.primaryButton}
            onClick={() => setAdding(true)}
          >
            {ui("Add member")}
          </button>
        )}
      </header>
      {isMembersLoading ? (
        <div className={styles.status} role="status">
          {ui("Loading members…")}
        </div>
      ) : error ? (
        <div className={styles.status}>
          <p className={styles.alert} role="alert">
            {ui(error)}
          </p>
          <button
            className={styles.secondaryButton}
            onClick={() => setReload((value) => value + 1)}
          >
            {ui("Try again")}
          </button>
        </div>
      ) : (
        <div className={styles.tableCard}>
          <div className={styles.desktopTable}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{ui("MEMBER")}</th>
                  <th>{ui("ROLE")}</th>
                  <th>{ui("JOINED")}</th>
                  <th aria-label={ui("Actions")} />
                </tr>
              </thead>
              <tbody>
                {result?.results.map((member) => (
                  <tr key={member.id}>
                    <td>{identity(member)}</td>
                    <td>
                      <span
                        className={`${styles.badge} ${member.role === "manager" ? styles.manager : ""}`}
                        data-role-tone={
                          member.role === "member" ? "member" : undefined
                        }
                      >
                        {member.role === "manager"
                          ? ui("Manager")
                          : ui("Member")}
                      </span>
                    </td>
                    <td>{joinedDate(member.joined_at)}</td>
                    <td>{actions(member)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={styles.mobileList}>
            {result?.results.map((member) => (
              <article className={styles.mobileCard} key={member.id}>
                <div className={styles.mobileTitle}>
                  {identity(member)}
                  {actions(member)}
                </div>
                <div className={styles.memberMeta}>
                  <span
                    className={`${styles.badge} ${member.role === "manager" ? styles.manager : ""}`}
                    data-role-tone={
                      member.role === "member" ? "member" : undefined
                    }
                  >
                    {member.role === "manager" ? ui("Manager") : ui("Member")}
                  </span>
                  <small>
                    {ui("Joined")} {joinedDate(member.joined_at)}
                  </small>
                </div>
              </article>
            ))}
          </div>
          <div className={styles.pagination}>
            <span>
              {ui("Showing")}{" "}
              {formatNumber(result?.results.length ? (page - 1) * 20 + 1 : 0)}–
              {formatNumber(
                result?.results.length
                  ? (page - 1) * 20 + result.results.length
                  : 0,
              )}{" "}
              {ui("of")} {formatNumber(result?.count ?? 0)}
            </span>
            <div className={styles.paginationButtons}>
              <button
                className={styles.secondaryButton}
                disabled={!result?.previous}
                onClick={() => setPage((value) => value - 1)}
              >
                {ui("Previous")}
              </button>
              <button
                className={styles.secondaryButton}
                disabled={!result?.next}
                onClick={() => setPage((value) => value + 1)}
              >
                {ui("Next")}
              </button>
            </div>
          </div>
        </div>
      )}
      <section className={styles.overview}>
        <header className={styles.sectionHeader}>
          <div>
            <h2>{ui("AI members")}</h2>
            <p className={styles.muted}>
              {ui("AI identities connected to this project.")}
            </p>
          </div>
          {permissions.canManage && (
            <button
              className={styles.primaryButton}
              onClick={() => setAddingAI(true)}
            >
              {ui("Add AI member")}
            </button>
          )}
        </header>

        {isAIMembersLoading ? (
          <div className={styles.status} role="status">
            {ui("Loading AI members...")}
          </div>
        ) : aiError ? (
          <div className={styles.status}>
            <p className={styles.alert} role="alert">
              {ui(aiError)}
            </p>
            <button
              className={styles.secondaryButton}
              onClick={() => setAiReload((value) => value + 1)}
            >
              {ui("Try again")}
            </button>
          </div>
        ) : (
          <div className={styles.tableCard}>
            {!aiResult?.results.length ? (
              <div className={styles.status}>
                {ui("No AI members have been added to this project yet.")}
              </div>
            ) : (
              <>
                <div className={styles.desktopTable}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>{ui("AI identity")}</th>
                        <th>{ui("Description")}</th>
                        <th>{ui("Joined")}</th>
                        <th aria-label={ui("Actions")} />
                      </tr>
                    </thead>
                    <tbody>
                      {aiResult.results.map((member) => (
                        <tr key={member.id}>
                          <td>
                            <div className={styles.memberIdentity}>
                              <span
                                className={styles.avatar}
                                aria-hidden="true"
                              >
                                {ui("AI")}
                              </span>
                              <span className={styles.email}>
                                {member.ai_name}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span className={styles.muted}>
                              {member.ai_description || "—"}
                            </span>
                          </td>
                          <td>{joinedDate(member.joined_at)}</td>
                          <td>
                            {permissions.canManage && (
                              <button
                                type="button"
                                className={styles.dangerButton}
                                onClick={() => {
                                  setAiRemoving(member);
                                  setAiRemoveError("");
                                }}
                              >
                                {ui("Remove")}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className={styles.mobileList}>
                  {aiResult.results.map((member) => (
                    <article className={styles.mobileCard} key={member.id}>
                      <div className={styles.mobileTitle}>
                        <div className={styles.memberIdentity}>
                          <span className={styles.avatar} aria-hidden="true">
                            {ui("AI")}
                          </span>
                          <span className={styles.email}>{member.ai_name}</span>
                        </div>
                        {permissions.canManage && (
                          <button
                            type="button"
                            className={styles.dangerButton}
                            onClick={() => {
                              setAiRemoving(member);
                              setAiRemoveError("");
                            }}
                          >
                            {ui("Remove")}
                          </button>
                        )}
                      </div>
                      {member.ai_description && (
                        <p className={styles.muted}>{member.ai_description}</p>
                      )}
                      <div className={styles.memberMeta}>
                        <small>
                          {ui("Joined")} {joinedDate(member.joined_at)}
                        </small>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}

            <div className={styles.pagination}>
              <span>
                {ui("Showing")}{" "}
                {formatNumber(
                  aiResult?.results.length ? (aiPage - 1) * 20 + 1 : 0,
                )}
                {"–"}
                {formatNumber(
                  aiResult?.results.length
                    ? (aiPage - 1) * 20 + aiResult.results.length
                    : 0,
                )}{" "}
                {ui("of")} {formatNumber(aiResult?.count ?? 0)}
              </span>
              <div className={styles.paginationButtons}>
                <button
                  className={styles.secondaryButton}
                  disabled={!aiResult?.previous}
                  onClick={() => setAiPage((value) => value - 1)}
                >
                  {ui("Previous")}
                </button>
                <button
                  className={styles.secondaryButton}
                  disabled={!aiResult?.next}
                  onClick={() => setAiPage((value) => value + 1)}
                >
                  {ui("Next")}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {addingAI && accessToken && (
        <AddAIMemberModal
          token={accessToken}
          slug={workspace.slug}
          workspaceName={workspace.name}
          projectId={project.id}
          projectName={project.name}
          onClose={() => setAddingAI(false)}
          onAdded={() => {
            setAddingAI(false);
            setAiPage(1);
            setAiReload((value) => value + 1);
          }}
        />
      )}

      {aiRemoving && (
        <ProjectDialog
          title={ui("Remove AI member?")}
          description={ui(
            "This AI identity will lose its connection to the project, but it will remain in the workspace.",
          )}
          busy={aiRemoveBusy}
          onClose={() => {
            if (!aiRemoveBusy) setAiRemoving(null);
          }}
        >
          {aiRemoveError && (
            <p className={styles.alert} role="alert">
              {ui(aiRemoveError)}
            </p>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={aiRemoveBusy}
              onClick={() => setAiRemoving(null)}
            >
              {ui("Cancel")}
            </button>
            <button
              type="button"
              className={styles.dangerButton}
              disabled={aiRemoveBusy}
              onClick={() => void confirmAIRemoval()}
            >
              {aiRemoveBusy ? ui("Removing...") : ui("Remove")}
            </button>
          </div>
        </ProjectDialog>
      )}
      {adding && accessToken && (
        <AddMemberModal
          token={accessToken}
          slug={workspace.slug}
          workspaceName={workspace.name}
          projectId={project.id}
          projectName={project.name}
          canAssignManagers={permissions.canAssignManagers}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            setReload((value) => value + 1);
          }}
        />
      )}
      {action && (
        <ProjectDialog
          title={
            blocked
              ? action.kind === "role"
                ? ui("Can’t change this role")
                : ui("Can’t remove this member")
              : action.kind === "role"
                ? ui(
                    "Make {0}?",
                    action.member.role === "manager" ? "member" : "manager",
                  )
                : ui("Remove {0}?", action.member.user_email)
          }
          description={
            action.kind === "remove"
              ? ui(
                  "They’ll lose access to {0} right away. They’ll stay in the workspace.",
                  project.name,
                )
              : ui("Update the project role for {0}.", action.member.user_email)
          }
          busy={busy}
          onClose={() => setAction(null)}
        >
          {actionError && (
            <p className={styles.alert} role="alert">
              {ui(actionError)}
            </p>
          )}
          <div className={styles.actions}>
            <button
              className={styles.secondaryButton}
              disabled={busy}
              onClick={() => setAction(null)}
            >
              {blocked ? ui("Close") : ui("Cancel")}
            </button>
            {!blocked && (
              <button
                className={
                  action.kind === "remove"
                    ? styles.dangerButton
                    : styles.primaryButton
                }
                disabled={busy}
                onClick={() => void confirm()}
              >
                {busy
                  ? ui("Saving…")
                  : action.kind === "remove"
                    ? ui("Remove member")
                    : ui("Change role")}
              </button>
            )}
          </div>
        </ProjectDialog>
      )}
    </div>
  );
}
