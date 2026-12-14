"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import {
  ApiError,
  createWorkspaceAIIdentity,
  getWorkspaceAIIdentities,
  type AIIdentity,
} from "@/lib/api";
import { useWorkspace } from "../workspace-context";
import styles from "./ai-identities.module.css";

export default function AIIdentitiesPage() {
  const { ui, formatDate, formatNumber } = useWorkspaceLocale();
  const { accessToken, isLoading: isAuthLoading } = useAuth();
  const workspace = useWorkspace();

  const [identities, setIdentities] = useState<AIIdentity[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState(false);

  const canCreate =
    workspace.role === "owner" || workspace.role === "admin";

  useEffect(() => {
    if (isAuthLoading) return;
    if (!accessToken) {
      setIsLoading(false);
      return;
    }

    const token = accessToken;
    let cancelled = false;

    async function loadIdentities() {
      setIsLoading(true);
      setError(null);

      try {
        const data = await getWorkspaceAIIdentities(
          token,
          workspace.slug,
          page,
        );

        if (cancelled) return;

        if (page > 1 && data.results.length === 0) {
          setPage((value) => Math.max(1, value - 1));
          return;
        }

        setIdentities(data.results);
        setCount(data.count);
        setHasNext(Boolean(data.next));
        setHasPrevious(Boolean(data.previous));
      } catch (err) {
        if (cancelled) return;

        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load AI identities.",
        );
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void loadIdentities();

    return () => {
      cancelled = true;
    };
  }, [accessToken, isAuthLoading, workspace.slug, page, reloadKey]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || !canCreate || isCreating) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setCreateError("Name is required.");
      return;
    }

    setIsCreating(true);
    setCreateError(null);
    setCreateSuccess(false);

    try {
      await createWorkspaceAIIdentity(
        accessToken,
        workspace.slug,
        {
          name: trimmedName,
          description,
        },
      );

      setName("");
      setDescription("");
      setPage(1);
      setCreateSuccess(true);
      setReloadKey((value) => value + 1);
    } catch (err) {
      setCreateError(
        err instanceof ApiError
          ? err.message
          : "Unable to create AI identity.",
      );
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <section className={styles.section}>
      <header className={styles.heading}>
        <div>
          <h2>{ui("AI identities")}</h2>
          <p>
            {ui("Manage AI identities available in this workspace.")}
          </p>
        </div>
        <span className={styles.count}>
          {formatNumber(count)} {ui("AI identities")}
        </span>
      </header>

      {canCreate && (
        <form className={styles.form} onSubmit={handleCreate}>
          <div className={styles.formHeading}>
            <h3>{ui("Create AI identity")}</h3>
            <p>{ui("Create an identity that can be added to projects.")}</p>
          </div>

          <label className={styles.field}>
            <span>{ui("Name")}</span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={150}
              required
              disabled={isCreating}
              placeholder={ui("Enter an AI identity name")}
            />
          </label>

          <label className={styles.field}>
            <span>{ui("Description")}</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={5000}
              rows={3}
              disabled={isCreating}
              placeholder={ui("Describe this AI identity (optional)")}
            />
          </label>

          {createError && (
            <p className={styles.error} role="alert">
              {ui(createError)}
            </p>
          )}

          {createSuccess && (
            <p className={styles.success} role="status">
              {ui("AI identity created successfully.")}
            </p>
          )}

          <div className={styles.formActions}>
            <button type="submit" disabled={isCreating || !name.trim()}>
              {isCreating ? ui("Creating...") : ui("Create identity")}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className={styles.status} role="status">
          {ui("Loading AI identities...")}
        </div>
      ) : error ? (
        <div className={styles.status} role="alert">
          <p className={styles.error}>{ui(error)}</p>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
          >
            {ui("Try again")}
          </button>
        </div>
      ) : identities.length === 0 ? (
        <div className={styles.status}>
          {ui("No AI identities found in this workspace.")}
        </div>
      ) : (
        <div className={styles.card}>
          <div className={styles.desktopTable}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{ui("AI identity")}</th>
                  <th>{ui("Description")}</th>
                  <th>{ui("Created")}</th>
                </tr>
              </thead>
              <tbody>
                {identities.map((identity) => (
                  <tr key={identity.id}>
                    <td>
                      <div className={styles.identity}>
                        <span className={styles.avatar} aria-hidden="true">
                          AI
                        </span>
                        <strong>{identity.name}</strong>
                      </div>
                    </td>
                    <td className={styles.description}>
                      {identity.description || "—"}
                    </td>
                    <td>
                      {formatDate(identity.created_at, {
                        dateStyle: "medium",
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={styles.mobileList}>
            {identities.map((identity) => (
              <article className={styles.mobileCard} key={identity.id}>
                <div className={styles.identity}>
                  <span className={styles.avatar} aria-hidden="true">
                    AI
                  </span>
                  <strong>{identity.name}</strong>
                </div>
                {identity.description && (
                  <p className={styles.description}>
                    {identity.description}
                  </p>
                )}
                <small>
                  {ui("Created")}{" "}
                  {formatDate(identity.created_at, {
                    dateStyle: "medium",
                  })}
                </small>
              </article>
            ))}
          </div>

          <footer className={styles.footer}>
            <span>
              {formatNumber(count)} {ui("AI identities total")}
            </span>
            <div className={styles.pagination}>
              <button
                type="button"
                disabled={!hasPrevious}
                onClick={() =>
                  setPage((value) => Math.max(1, value - 1))
                }
              >
                {ui("Previous")}
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setPage((value) => value + 1)}
              >
                {ui("Next")}
              </button>
            </div>
          </footer>
        </div>
      )}
    </section>
  );
}
