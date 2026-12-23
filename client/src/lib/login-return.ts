import { getAiConsentReturn } from "@/lib/ai-consent";
import { getArticleReturn } from "@/lib/blog-return";
import { getSafeInvitationReturn, readInvitationReturn, saveInvitationReturn } from "@/lib/invitation-return";

const GOOGLE_RETURN_KEY = "teamboard:google-ai-return";

export function saveGoogleReturn({ hash, search }: Pick<Location, "hash" | "search">) {
  const next = new URLSearchParams(search).get("next");
  saveInvitationReturn(next);
  const destination = getAiConsentReturn(hash) ? hash : getArticleReturn(next);
  try {
    if (destination) sessionStorage.setItem(GOOGLE_RETURN_KEY, destination);
    else sessionStorage.removeItem(GOOGLE_RETURN_KEY);
  } catch {
    // Google sign-in still works when storage is disabled.
  }
}

function consumeGoogleReturn() {
  try {
    const saved = sessionStorage.getItem(GOOGLE_RETURN_KEY);
    sessionStorage.removeItem(GOOGLE_RETURN_KEY);
    return saved;
  } catch {
    return null;
  }
}

// Neither the address bar nor session storage is a trusted navigation target.
// Each parser reconstructs a fixed application route from validated fields.
export function resolveLoginReturn({ hash, search }: Pick<Location, "hash" | "search">) {
  const params = new URLSearchParams(search);
  const saved = params.get("google") === "success" ? consumeGoogleReturn() : null;
  const ai = getAiConsentReturn(hash) ?? getAiConsentReturn(saved ?? "");
  if (ai) return ai;

  const next = params.get("next");
  const article = getArticleReturn(saved) ?? getArticleReturn(next);
  if (article) return article;

  const invitation = getSafeInvitationReturn(next);
  if (invitation) saveInvitationReturn(invitation);
  return invitation ?? readInvitationReturn() ?? "/dashboard";
}
