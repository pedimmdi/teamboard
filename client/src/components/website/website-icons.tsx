import type { SVGProps } from "react";

const paths = {
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  link: <path d="M10 13a5 5 0 0 0 7.5.6l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7m2.3 5.8a5 5 0 0 0-7.5-.6l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7" />,
  heart: <path d="M12 21 3.8 13A5.8 5.8 0 1 1 12 4.8 5.8 5.8 0 1 1 20.2 13Z" />,
  copy: <><rect x="8" y="8" width="13" height="13" rx="3" /><path d="M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2" /></>,
  board: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16m6-16v16" /></>,
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.7-4A8.5 8.5 0 1 1 21 11.5ZM8 11.5h8" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18m-12 5h6" /></>,
  reports: <><path d="M3 4v16h18M8 15v-3m5 3V8m5 7V5" /><circle cx="8" cy="8" r="1" /></>,
  inbox: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  code: <path d="m7 7-5 5 5 5m10-10 5 5-5 5m-3-13-4 16" />,
};

export function WebsiteIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {paths[name]}
    </svg>
  );
}
