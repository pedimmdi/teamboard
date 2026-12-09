import type { ReactNode } from "react";
import { GoogleAvailability } from "@/components/auth/GoogleSignIn";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <GoogleAvailability enabled={Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID)}>{children}</GoogleAvailability>;
}
