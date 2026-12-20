import Image from "next/image";
import Link from "next/link";
import { WebsiteIcon } from "@/components/website/website-icons";
import McpUrlCopy from "@/components/website/mcp-url-copy";
import { getLocale } from "@/lib/server-preferences";
import { publicMetadata, websitePath } from "@/lib/website";
import styles from "../website.module.css";
import support from "./support.module.css";

const ADDRESS = "TEotSbpaCbrNK1jyzPSQxUxCeXjGhPdoTP";
const copy = {
  en: { title: "Support TeamBoard", description: "Voluntary contributions help cover hosting and ongoing development of TeamBoard", wallet: "Payment details", currency: "Currency", network: "Network", address: "Wallet address", qr: "QR code for the TeamBoard TRON wallet", warning: "Send only USDT over TRON (TRC20). Transfers on another network may be lost", contact: "Get in touch", copy: { action: "Copy address", success: "Wallet address copied", failure: "Select and copy the address manually" } },
  fa: { title: "حمایت از تیم بورد", description: "حمایت داوطلبانهٔ شما بخشی از هزینه‌های سرور و ادامهٔ توسعهٔ تیم بورد را پوشش می‌دهد", wallet: "اطلاعات پرداخت", currency: "ارز", network: "شبکه", address: "آدرس کیف پول", qr: "کد QR کیف پول ترون تیم بورد", warning: "فقط تتر را از طریق شبکهٔ ترون (TRC20) ارسال کنید. ارسال در شبکه‌ای دیگر ممکن است باعث از دست رفتن مبلغ شود", contact: "ارتباط با تیم بورد", copy: { action: "کپی آدرس", success: "آدرس کیف پول کپی شد", failure: "آدرس را انتخاب و دستی کپی کنید" } },
};

export async function generateMetadata() {
  const locale = await getLocale();
  return publicMetadata(copy[locale].title, copy[locale].description, "/support", locale);
}

export default async function SupportPage() {
  const locale = await getLocale();
  const t = copy[locale];
  return <article className={support.page}>
    <header className={styles.masthead}><h1>{t.title}</h1><p>{t.description}</p></header>
    <section className={support.wallet}>
      <div>
        <h2><span className={styles.featureIcon}><WebsiteIcon name="heart" /></span>{t.wallet}</h2>
        <dl><dt>{t.currency}</dt><dd><bdi>Tether (USDT)</bdi></dd><dt>{t.network}</dt><dd><bdi>TRON (TRC20)</bdi></dd></dl>
        <p>{t.address}</p><McpUrlCopy url={ADDRESS} labels={t.copy} />
      </div>
      <Image src="/support-wallet.svg" width={164} height={164} alt={t.qr} unoptimized />
    </section>
    <p className={support.warning}>{t.warning}</p>
    <Link className={styles.textLink} href={websitePath("/contact", locale)}>{t.contact}</Link>
  </article>;
}
