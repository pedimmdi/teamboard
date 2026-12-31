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
    seoTitle: "Connect ChatGPT to TeamBoard with MCP",
    title: "AI-powered project management with MCP",
    preview: "An AI assistant connected to a TeamBoard project board, with a checklist, calendar and chat",
    description: "Connect ChatGPT to TeamBoard using MCP to manage projects, tasks, calendars, and team conversations within your account permissions.",
    lead: "Connect TeamBoard to ChatGPT through the Model Context Protocol (MCP). Manage projects, tasks, calendars, and team conversations with AI, within your account permissions.",
    seeSetup: "ChatGPT connection guide",
    developerGuide: "MCP documentation",
    serverUrl: "TeamBoard MCP server URL",
    endpointDescription: "Use this server URL to connect ChatGPT to TeamBoard through a custom MCP connection. Access is authorized using OAuth.",
    copy: { action: "Copy server URL", success: "Server URL copied", failure: "Select and copy the URL manually" },
    promptsTitle: "Manage projects and tasks with ChatGPT",
    promptsDescription: "Connect ChatGPT to TeamBoard to access project information, manage tasks, and stay informed about your team's work. Creating and editing records requires write access, while task deletion requires your confirmation.",
    prompts: [
      { caption: "Project and workspace management", capability: "Explore your workspaces, projects, team members, invitations, dashboards, and account information.", question: "Review the Website project and show me which team members have access.", icon: "board" },
      { caption: "Task management and attachments", capability: "Find team tasks, overdue work, deadlines, assignees, comments, and available attachment details.", question: "Find my overdue tasks and show me the details of the most urgent one.", icon: "board" },
      { caption: "Team communication and notifications", capability: "Review team conversations and notifications, summarize messages, and with write access, send messages or start direct conversations.", question: "Summarize the latest Backend team messages and show my unread notifications.", icon: "chat" },
      { caption: "Project scheduling and reminders", capability: "Review project calendars, events, timelines, and reminders. With write access, create or manage events and task reminders.", question: "Schedule a project meeting for Friday at 10 AM Tehran time and remind me one day before the launch deadline.", icon: "calendar" },
      { caption: "Project reports and progress analysis", capability: "Review task reports, activity history, and team workload to understand project progress. Access public TeamBoard blog articles.", question: "Compare this week's team activity with last week and summarize each member's workload.", icon: "reports" },
      { caption: "Create and update projects and tasks", capability: "With write access, create or update projects, workspaces, tasks, and comments, and move task cards between Kanban board columns.", question: "Create a task called “Review homepage” in the Website project, assign it to Ali, and move it to In Progress.", icon: "board" },
      { caption: "Task deletion with user approval", capability: "Request deletion of tasks you have permission to manage. A task is deleted only after you review and approve the request in TeamBoard.", question: "Request deletion of my duplicate task and show me the approval link.", icon: "lock" },
    ],
    setupTitle: "How to connect ChatGPT to TeamBoard with MCP",
    setupSteps: [
      "Sign in to ChatGPT, open Plugins, and choose Add custom MCP server.",
      "Enter TeamBoard as the name and provide the MCP server URL under Connection.",
      "Choose OAuth authentication, review the connection warning, and create the plugin.",
      "Sign in to TeamBoard, authorize the requested permissions, and review the available tools in ChatGPT.",
    ],
    developerNote: "The current Plugins flow opens directly from Plugins. Developer Mode is unnecessary for this flow",
    openChatGpt: "Open ChatGPT Plugins",
    useTitle: "How to use TeamBoard in ChatGPT",
    useDescription: "In a ChatGPT conversation, mention @TeamBoard and select the plugin. Then ask about your projects, tasks, or team information.",
    useExample: "Show my open tasks in the Website project.",
    securityTitle: "AI security and access control",
    security: "TeamBoard uses OAuth to authorize ChatGPT connections. Each request is checked against your current account permissions, and ChatGPT receives only the results of authorized requests.",
    disconnectTitle: "Manage and revoke AI connections",
    disconnect: "Manage your AI connections in TeamBoard's security settings and revoke access for individual or all connected clients. You can also remove TeamBoard from ChatGPT Plugins.",
    privacy: "TeamBoard privacy policy",
    manage: "Manage AI connections",
  },
  fa: {
    seoTitle: "اتصال ChatGPT به تیم بورد با MCP",
    title: "مدیریت پروژه با هوش مصنوعی و MCP",
    preview: "دستیار هوش مصنوعی متصل به تابلوی پروژه در تیم بورد، همراه با چک‌لیست، تقویم و گفت‌وگو",
    description: "با اتصال ChatGPT به تیم بورد از طریق MCP، پروژه‌ها، وظایف، تقویم و گفت‌وگوهای تیمی خود را در محدوده دسترسی حسابتان مدیریت کنید.",
    lead: "تیم بورد را از طریق پروتکل Model Context Protocol (MCP) به ChatGPT متصل کنید. پروژه‌ها، وظایف، تقویم و گفت‌وگوهای تیمی خود را با کمک هوش مصنوعی و در محدوده دسترسی حسابتان مدیریت کنید.",
    seeSetup: "راهنمای اتصال به ChatGPT",
    developerGuide: "مستندات MCP",
    serverUrl: "نشانی سرور MCP تیم بورد",
    endpointDescription: "برای اتصال ChatGPT به تیم بورد، این نشانی را در تنظیمات اتصال سفارشی وارد کنید. تأیید دسترسی با OAuth انجام می‌شود.",
    copy: { action: "کپی نشانی سرور", success: "نشانی سرور کپی شد", failure: "نشانی را انتخاب کنید و دستی کپی کنید" },
    promptsTitle: "مدیریت پروژه و وظایف با ChatGPT",
    promptsDescription: "با اتصال ChatGPT به تیم بورد، می‌توانید اطلاعات پروژه‌ها را بررسی کنید، وظایف را مدیریت کنید و از وضعیت تیم خود مطلع شوید. ایجاد و ویرایش اطلاعات به مجوز نوشتن و حذف وظایف به تأیید شما نیاز دارد.",
    prompts: [
      { caption: "مدیریت پروژه‌ها و فضاهای کاری", capability: "فضاهای کاری، پروژه‌ها، اعضای تیم، دعوت‌نامه‌ها، داشبوردها و اطلاعات حساب خود را بررسی کنید.", question: "وضعیت پروژه وب‌سایت را بررسی کن و اعضای دارای دسترسی به آن را نشان بده.", icon: "board" },
      { caption: "مدیریت وظایف و پیوست‌ها", capability: "وظایف تیمی، کارهای عقب‌افتاده، مهلت انجام، مسئولان، نظرها و اطلاعات پیوست‌های مجاز را بررسی کنید.", question: "وظایف عقب‌افتاده من را پیدا کن و جزئیات فوری‌ترین وظیفه را نشان بده.", icon: "board" },
      { caption: "ارتباطات تیمی و اعلان‌ها", capability: "گفت‌وگوهای تیمی و اعلان‌ها را بررسی کنید، پیام‌ها را خلاصه کنید و با مجوز لازم، پیام جدید بفرستید یا گفت‌وگوی مستقیم شروع کنید.", question: "پیام‌های اخیر تیم بک‌اند را خلاصه کن و اعلان‌های خوانده‌نشده من را نشان بده.", icon: "chat" },
      { caption: "برنامه‌ریزی پروژه و یادآورها", capability: "تقویم پروژه، رویدادها، خط زمانی و یادآورها را بررسی کنید و با مجوز لازم، رویدادها و یادآورهای وظایف را مدیریت کنید.", question: "برای جمعه ساعت ۱۰ به وقت ایران جلسه پروژه تنظیم کن و یک روز قبل از مهلت انتشار به من یادآوری کن.", icon: "calendar" },
      { caption: "گزارش‌ها و تحلیل پیشرفت پروژه", capability: "گزارش وظایف، تاریخچه فعالیت‌ها و حجم کار اعضای تیم را بررسی کنید. همچنین به مقالات عمومی وبلاگ تیم بورد دسترسی داشته باشید.", question: "عملکرد تیم در این هفته را با هفته قبل مقایسه کن و گزارشی از حجم کار اعضا ارائه بده.", icon: "reports" },
      { caption: "ایجاد و ویرایش پروژه‌ها و وظایف", capability: "با مجوز لازم، پروژه‌ها، فضاهای کاری، وظایف و نظرها را ایجاد یا ویرایش کنید و کارت‌ها را بین ستون‌های برد کانبان جابه‌جا کنید.", question: "در پروژه وب‌سایت وظیفه‌ای با عنوان «بازبینی صفحه اصلی» برای علی ایجاد کن و آن را به ستون در حال انجام منتقل کن.", icon: "board" },
      { caption: "حذف وظایف با تأیید کاربر", capability: "برای حذف وظایفی که مجوز مدیریت آن‌ها را دارید درخواست ثبت کنید. حذف نهایی تنها پس از بررسی و تأیید شما در تیم بورد انجام می‌شود.", question: "برای حذف وظیفه تکراری من درخواست ثبت کن و لینک تأیید را نشان بده.", icon: "lock" },
    ],
    setupTitle: "آموزش اتصال ChatGPT به تیم بورد با MCP",
    setupSteps: [
      "وارد ChatGPT شوید، بخش Plugins را باز کنید و گزینه Add custom MCP server را انتخاب کنید.",
      "نام TeamBoard را وارد کنید و نشانی سرور MCP را در بخش Connection قرار دهید.",
      "روش احراز هویت OAuth را انتخاب کنید، هشدار اتصال را بررسی کنید و افزونه را بسازید.",
      "وارد حساب تیم بورد شوید، مجوزهای درخواستی را تأیید کنید و ابزارهای در دسترس را در ChatGPT بررسی کنید.",
    ],
    developerNote: "از بخش Plugins می‌توانید مستقیماً متصل شوید و نیازی به فعال‌کردن Developer Mode ندارید",
    openChatGpt: "باز کردن Plugins در ChatGPT",
    useTitle: "استفاده از تیم بورد در ChatGPT",
    useDescription: "در گفت‌وگوی ChatGPT، عبارت ‎@TeamBoard را وارد و تیم بورد را انتخاب کنید. سپس درخواست خود را درباره پروژه‌ها، وظایف یا اطلاعات تیم بنویسید.",
    useExample: "وظایف باز من در پروژه وب‌سایت را نشان بده.",
    securityTitle: "امنیت اطلاعات و کنترل دسترسی هوش مصنوعی",
    security: "اتصال ChatGPT به تیم بورد از طریق OAuth انجام می‌شود. هر درخواست بر اساس مجوزهای فعلی حساب شما بررسی می‌شود. ChatGPT تنها به نتایج درخواست‌های مجاز دسترسی پیدا می‌کند.",
    disconnectTitle: "مدیریت و لغو اتصال هوش مصنوعی",
    disconnect: "در بخش امنیت حساب تیم بورد می‌توانید اتصال‌های هوش مصنوعی خود را مدیریت کرده و دسترسی هر سرویس یا تمام سرویس‌ها را لغو کنید. همچنین امکان حذف اتصال از بخش Plugins در ChatGPT وجود دارد.",
    privacy: "سیاست حریم خصوصی تیم بورد",
    manage: "مدیریت اتصال‌های هوش مصنوعی",
  },
} satisfies Record<WebsiteLocale, { prompts: Prompt[]; [key: string]: unknown }>;
