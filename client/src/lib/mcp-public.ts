import type { WebsiteLocale } from "./website";

export function getMcpPublicUrl(configured: string | undefined): string | null {
  if (!configured?.trim()) return null;
  try {
    const url = new URL(configured.trim());
    const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/;
    const privateName = /(?:^|\.)(?:localhost|local|internal|test|example|invalid|onion)$/;
    if (
      url.protocol !== "https:" || !domain.test(url.hostname) || privateName.test(url.hostname) ||
      url.port || url.href !== `${url.origin}/mcp`
    ) return null;
    return url.href;
  } catch {
    return null;
  }
}

export const chatGptGuide = "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt";
export const officialMcpUrl = "https://teamboardapp.ir/mcp";

type Prompt = { caption: string; capability: string; question: string; icon: "board" | "chat" | "inbox" | "reports" | "calendar" | "lock" };

export const mcpPageCopy = {
  en: {
    title: "AI integrations with MCP",
    description: "Connect TeamBoard to ChatGPT to read and manage workspaces, projects, tasks and more with your account permissions.",
    lead: "Bring your TeamBoard tasks, project context and conversations into the AI tools you use. Model Context Protocol (MCP) gives those tools a standard way to request the information your account can access.",
    seeSetup: "View connection guides",
    developerGuide: "Developer documentation",
    serverUrl: "MCP server URL",
    endpointDescription: "Use this address in your AI app’s custom connection settings. TeamBoard uses OAuth for authorization.",
    copy: { action: "Copy URL", success: "Server URL copied.", failure: "Select and copy the URL manually." },
    promptsTitle: "What you can ask",
    promptsDescription: "The available tools follow your TeamBoard permissions. Creating and editing records requires write access. Task deletion requires your approval in TeamBoard.",
    prompts: [
      { caption: "Workspaces and projects", capability: "View your account and session summary, workspaces, projects, members, invitations and dashboards.", question: "Who can access the Website project, and what is on its dashboard?", icon: "board" },
      { caption: "Tasks and files", capability: "Find tasks, read their details and comments, and see available attachment information.", question: "Find my overdue Website tasks and show the comments and attachments for the most urgent one.", icon: "board" },
      { caption: "Chats and notifications", capability: "Read chats, messages, attachment details and unread counts. With write access, start direct chats, send messages or mark notifications as read.", question: "Summarize the latest Backend chat messages and show my unread notifications.", icon: "chat" },
      { caption: "Calendar and reminders", capability: "Read events, timelines and reminders. With write access, create or edit events and create, edit or cancel your task reminders.", question: "Add a project meeting on Friday at 10:00 Asia/Tehran and remind me one day before the launch task.", icon: "calendar" },
      { caption: "Reports and articles", capability: "Read task reports, activity history, workload and public blog posts.", question: "Compare this week's task activity with last week and summarize the project workload.", icon: "reports" },
      { caption: "Create or edit work", capability: "Create or update workspaces, projects, tasks and task comments. Move tasks between board columns.", question: "Create a task called Review landing page in Website for Ali and move it to In progress. Ask if anything is unclear.", icon: "board" },
      { caption: "Approve task deletion", capability: "Request deletion of a task you can manage. TeamBoard opens a review page where you confirm the exact task before deleting it.", question: "Request deletion of my duplicate task and show me the approval link.", icon: "lock" },
    ],
    setupTitle: "Connect ChatGPT",
    setupSteps: [
      "Sign in to ChatGPT on the web and open Plugins. Select the plus button and choose Add custom MCP server.",
      "Enter TeamBoard as the name. Under Connection, select Server URL and paste the address below.",
      "Select OAuth. Review the connection warning and create the plugin.",
      "Sign in to TeamBoard when prompted, approve the requested access and review the discovered tools in ChatGPT.",
    ],
    developerNote: "The current Plugins flow opens directly from Plugins. Developer Mode is unnecessary for this flow.",
    openChatGpt: "Open ChatGPT Plugins",
    useTitle: "Use @TeamBoard in a chat",
    useDescription: "In a ChatGPT conversation, type @TeamBoard and select TeamBoard from the list. Mention it again when a follow-up needs fresh data or another action.",
    useExample: "Show my open tasks in the Website project.",
    securityTitle: "You control access",
    security: "Sign in and approve access on TeamBoard. Each call uses an MCP credential and checks your current permissions. ChatGPT receives the results of the calls it makes.",
    disconnectTitle: "Disconnect and revoke",
    disconnect: "In TeamBoard, open Security → AI connections to revoke one client or all clients. You can also remove TeamBoard from ChatGPT Plugins.",
    privacy: "TeamBoard privacy policy",
    manage: "Manage AI connections",
  },
  fa: {
    title: "اتصال به هوش مصنوعی با MCP",
    description: "تیم‌برد را به ChatGPT وصل کنید تا فضاهای کاری، پروژه‌ها و کارها را در محدودهٔ دسترسی حساب‌تان بررسی و مدیریت کنید.",
    lead: "کارها، اطلاعات پروژه‌ها و گفتگوهای تیم‌برد را در ابزار هوش مصنوعی‌تان بررسی کنید. پروتکل زمینهٔ مدل (MCP) راهی استاندارد برای درخواست اطلاعاتی است که حساب شما در تیم‌برد به آن‌ها دسترسی دارد.",
    seeSetup: "مشاهدهٔ راهنمای اتصال",
    developerGuide: "مستندات توسعه‌دهندگان",
    serverUrl: "نشانی سرور MCP",
    endpointDescription: "این نشانی را در تنظیمات اتصال سفارشی ابزار هوش مصنوعی وارد کنید. تیم‌برد دسترسی را با OAuth تأیید می‌کند.",
    copy: { action: "کپی نشانی", success: "نشانی سرور کپی شد.", failure: "نشانی را انتخاب کنید و دستی کپی کنید." },
    promptsTitle: "چه سؤال‌هایی می‌توانید بپرسید؟",
    promptsDescription: "ابزارها تابع مجوزهای حساب شما در تیم‌برد هستند. ایجاد و ویرایش به دسترسی نوشتن نیاز دارد و حذف کار با تأیید شما در تیم‌برد انجام می‌شود.",
    prompts: [
      { caption: "فضاهای کاری و پروژه‌ها", capability: "اطلاعات حساب و خلاصهٔ نشست‌ها، فضاهای کاری، پروژه‌ها، اعضا، دعوت‌ها و داشبوردها را ببینید.", question: "چه کسانی به پروژهٔ وب‌سایت دسترسی دارند و داشبورد آن چه وضعیتی دارد؟", icon: "board" },
      { caption: "کارها و پیوست‌ها", capability: "کارها را پیدا کنید و جزئیات، نظرها و مشخصات پیوست‌های مجاز را ببینید.", question: "کارهای عقب‌افتادهٔ من در وب‌سایت را پیدا کن و نظرها و پیوست‌های فوری‌ترین کار را نشان بده.", icon: "board" },
      { caption: "گفتگو و اعلان‌ها", capability: "گفتگوها، پیام‌ها، مشخصات پیوست‌ها و تعداد موارد خوانده‌نشده را ببینید. با مجوز نوشتن، گفتگوی مستقیم شروع کنید، پیام بفرستید یا اعلان‌ها را خوانده‌شده کنید.", question: "پیام‌های اخیر گفتگوی بک‌اند را خلاصه کن و اعلان‌های خوانده‌نشدهٔ من را نشان بده.", icon: "chat" },
      { caption: "تقویم و یادآورها", capability: "رویدادها، خط زمانی و یادآورها را ببینید. با مجوز نوشتن، رویداد بسازید یا ویرایش کنید و یادآور کار را بسازید، تغییر دهید یا لغو کنید.", question: "برای جمعه ساعت ۱۰ به وقت ایران یک جلسهٔ پروژه بگذار و یک روز قبل از مهلت انتشار به من یادآوری کن.", icon: "calendar" },
      { caption: "گزارش‌ها و مقاله‌ها", capability: "گزارش کارها، تاریخچهٔ فعالیت، حجم کار اعضا و مقاله‌های عمومی بلاگ را بخوانید.", question: "فعالیت این هفته را با هفتهٔ قبل مقایسه کن و حجم کار اعضای پروژه را خلاصه کن.", icon: "reports" },
      { caption: "ایجاد و ویرایش کار", capability: "فضای کاری، پروژه، کار و نظر بسازید یا ویرایش کنید و کارها را بین ستون‌های برد جابه‌جا کنید.", question: "در پروژهٔ وب‌سایت کار «بازبینی صفحهٔ خانه» را برای علی ثبت کن و به ستون در حال انجام ببر. اگر موردی مبهم است، بپرس.", icon: "board" },
      { caption: "حذف کار با تأیید", capability: "برای کاری که اجازهٔ مدیریت آن را دارید درخواست حذف بدهید و در صفحهٔ بررسی تیم‌برد، حذف همان کار را تأیید کنید.", question: "برای کار تکراری‌ام درخواست حذف بده و لینک تأیید را نشان بده.", icon: "lock" },
    ],
    setupTitle: "اتصال به ChatGPT",
    setupSteps: [
      "در نسخهٔ وب ChatGPT وارد حساب شوید و Plugins را باز کنید. دکمهٔ مثبت را بزنید و Add custom MCP server را انتخاب کنید.",
      "نام TeamBoard را وارد کنید. در بخش Connection، گزینهٔ Server URL را انتخاب کنید و نشانی زیر را وارد کنید.",
      "روش OAuth را انتخاب کنید، هشدار اتصال را بخوانید و افزونه را بسازید.",
      "وقتی از شما خواسته شد وارد تیم‌برد شوید و دسترسی درخواستی را تأیید کنید. سپس ابزارهای شناسایی‌شده را در ChatGPT بررسی کنید.",
    ],
    developerNote: "در رابط فعلی، اتصال از خود Plugins شروع می‌شود و به فعال‌سازی Developer Mode نیاز ندارد.",
    openChatGpt: "باز کردن Plugins در ChatGPT",
    useTitle: "استفاده از @TeamBoard در گفتگو",
    useDescription: "در گفتگوی ChatGPT عبارت @TeamBoard را بنویسید و تیم‌برد را از فهرست انتخاب کنید. اگر پیام بعدی به دادهٔ تازه یا انجام کار دیگری نیاز دارد، دوباره آن را انتخاب کنید.",
    useExample: "کارهای باز من در پروژهٔ وب‌سایت را نشان بده.",
    securityTitle: "دسترسی در اختیار شماست",
    security: "ورود و تأیید دسترسی در خود تیم‌برد انجام می‌شود. هر درخواست با اعتبارنامهٔ MCP و مجوزهای فعلی حساب بررسی می‌شود. ChatGPT نتیجهٔ درخواست‌هایش را دریافت می‌کند.",
    disconnectTitle: "قطع اتصال و لغو دسترسی",
    disconnect: "در تیم‌برد، بخش «امنیت» و سپس «اتصال‌های هوش مصنوعی» را باز کنید و دسترسی یک برنامه یا همهٔ برنامه‌ها را لغو کنید. می‌توانید تیم‌برد را از Plugins در ChatGPT هم بردارید.",
    privacy: "سیاست حریم خصوصی تیم‌برد",
    manage: "مدیریت اتصال‌های هوش مصنوعی",
  },
} satisfies Record<WebsiteLocale, { prompts: Prompt[]; [key: string]: unknown }>;
