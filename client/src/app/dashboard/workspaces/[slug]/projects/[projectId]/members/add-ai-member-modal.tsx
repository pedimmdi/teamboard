"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import { useEffect, useId, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  addProjectAIMember,
  ApiError,
  getProjectAIMembers,
  getWorkspaceAIIdentities,
  type AIIdentity,
} from "@/lib/api";
import ProjectDialog from "../../project-dialog";
import styles from "../../projects.module.css";

export default function AddAIMemberModal({
  token,
  slug,
  workspaceName,
  projectId,
  projectName,
  onClose,
  onAdded,
}: {
  token: string;
  slug: string;
  workspaceName: string;
  projectId: string;
  projectName: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const { ui } = useWorkspaceLocale();
  const id = useId();
  const [identities, setIdentities] = useState<AIIdentity[]>([]);
  const [identityId, setIdentityId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");
      setIdentityId("");

      try {
        const existing = new Set<string>();

        for (let page = 1; ; page++) {
          const data = await getProjectAIMembers(
            token,
            slug,
            projectId,
            page,
          );

          if (cancelled) return;

          data.results.forEach((member) => {
            existing.add(member.ai_identity_id);
          });

          if (!data.next || page >= Math.ceil(data.count / 20)) break;
        }

        const available: AIIdentity[] = [];

        for (let page = 1; ; page++) {
          const data = await getWorkspaceAIIdentities(token, slug, page);

          if (cancelled) return;

          available.push(
            ...data.results.filter((identity) => !existing.has(identity.id)),
          );

          if (!data.next || page >= Math.ceil(data.count / 20)) break;
        }

        if (!cancelled) setIdentities(available);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load AI identities.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [token, slug, projectId, reload]);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (busy || !identityId) return;

    setBusy(true);
    setError("");

    try {
      await addProjectAIMember(token, slug, projectId, identityId);
      onAdded();
    } catch (err) {
      const fields = err instanceof ApiError ? err.errors : null;
      const messages = fields
        ? [fields.ai_identity_id, fields.detail]
            .filter(Boolean)
            .flat()
            .join(" ")
        : "";

      setError(
        messages ||
          (err instanceof Error ? err.message : "Unable to add AI member."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProjectDialog
      title={ui("Add AI member")}
      description={ui(
        "Choose an AI identity from {0} to add it to {1}.",
        workspaceName,
        projectName,
      )}
      busy={busy}
      onClose={onClose}
    >
      {loading ? (
        <p role="status" className={styles.muted}>
          {ui("Loading AI identities…")}
        </p>
      ) : (
        <form className={styles.form} onSubmit={submit}>
          {error && (
            <p className={styles.alert} role="alert">
              {ui(error)}
            </p>
          )}

          {!identities.length ? (
            <>
              <p className={styles.muted}>
                {ui(
                  "No available AI identities. Create an AI identity in this workspace first, or all identities may already be assigned to this project.",
                )}
              </p>
              <Link
                href={`/dashboard/workspaces/${encodeURIComponent(slug)}/ai-identities`}
                className={styles.secondaryButton}
              >
                {ui("Manage AI identities")}
              </Link>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setReload((value) => value + 1)}
              >
                {ui("Reload AI identities")}
              </button>
            </>
          ) : (
            <div className={styles.field}>
              <label htmlFor={`${id}-identity`}>
                {ui("AI identity")}
              </label>
              <select
                id={`${id}-identity`}
                value={identityId}
                disabled={busy}
                onChange={(event) => setIdentityId(event.target.value)}
                required
              >
                <option value="">
                  {ui("Select an AI identity")}
                </option>
                {identities.map((identity) => (
                  <option key={identity.id} value={identity.id}>
                    {identity.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={busy}
              onClick={onClose}
            >
              {ui("Cancel")}
            </button>

            {identities.length > 0 && (
              <button
                className={styles.primaryButton}
                disabled={busy || !identityId}
              >
                {busy ? ui("Adding…") : ui("Add AI member")}
              </button>
            )}
          </div>
        </form>
      )}
    </ProjectDialog>
  );
}
