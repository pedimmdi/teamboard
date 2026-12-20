import BrandMark from "./BrandMark";
import styles from "./BrandWordmark.module.css";

export default function BrandWordmark({ locale }: { locale: "en" | "fa" }) {
  const persian = locale === "fa";
  return (
    <span className={styles.wordmark} dir={persian ? "rtl" : "ltr"} role="img" aria-label={persian ? "تیم بورد" : "TeamBoard"}>
      <span aria-hidden="true">{persian ? "تیم" : "teamb"}</span>
      <span className={styles.mark} aria-hidden="true"><BrandMark /></span>
      <span aria-hidden="true">{persian ? "بورد" : "ard"}</span>
    </span>
  );
}
