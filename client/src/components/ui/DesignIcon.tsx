import styles from "./design-icon.module.css";

export default function DesignIcon({
  name,
}: {
  name: "folder" | "users" | "settings" | "arrow-right" | "chevron-right" | "chevron-down" | "more-horizontal";
}) {
  return (
    <span
      className={name.endsWith("-right") ? `${styles.icon} ${styles.forward}` : styles.icon}
      style={{ maskImage: `url('/icons/${name}.svg')` }}
      aria-hidden="true"
    />
  );
}
