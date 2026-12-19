import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import type { PaginatedProjectMembers } from "@/lib/api";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import styles from "../projects.module.css";

export default function ProjectSummary({ team, membersHref }: {
  team: PaginatedProjectMembers | null;
  membersHref: string;
}) {
  const { ui, formatNumber } = useWorkspaceLocale();
  return (
    <Link href={membersHref} className={styles.teamPreview}>
      {team && <>
        <span className={styles.avatars}>
          {team.results.slice(0, 3).map((member) => (
            <span key={member.id} title={member.user_email}>
              <Avatar className={styles.avatar} src={member.avatar}
                fallback={member.user_email.charAt(0).toUpperCase()} size={32} />
            </span>
          ))}
        </span>
        <span>{ui("Members")} · {formatNumber(team.count)}</span>
      </>}
      <strong>{ui("View members")}</strong>
    </Link>
  );
}
