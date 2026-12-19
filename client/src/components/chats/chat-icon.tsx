const icons = {
  chat: <path d="M21 15a4 4 0 0 1-4 4H9l-6 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4ZM7 9h10M7 13h6" />,
  search: <><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" /></>,
  folder: <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />,
  clip: <path d="m21 11-9 9A6.35 6.35 0 0 1 3 11l9-9a4 4 0 1 1 5.7 5.7l-9 9a1.8 1.8 0 1 1-2.5-2.5l8-8" />,
  file: <path d="M5 3h9l5 5v13H5Zm8 0v6h6M9 13h6m-6 4h4" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
  send: <path d="m3 3 18 9-18 9 2-9Zm2 9h16" />,
  back: <path d="M20 12H4m7-7-7 7 7 7" />,
};

export default function ChatIcon({ name = "chat", size = 20 }: { name?: keyof typeof icons; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}
