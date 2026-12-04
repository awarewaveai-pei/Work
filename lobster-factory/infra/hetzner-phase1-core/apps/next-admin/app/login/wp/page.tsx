import { cookies, headers } from "next/headers";
import { DOOR_BIND_COOKIE, pressedHere } from "@/lib/auth/door-bind";
import { WpSignIn } from "./WpSignIn";

// Where aware-wave.com sends a member who pressed 「進入」 (lib/auth/sources/awarewave-wp.ts). Under /login, so the
// middleware matcher skips it on every door: the person has no session on this door yet. Same frame as /login.
// pressed: sha256 of the press cookie when this browser pressed (lib/auth/door-bind.ts), else null.
export const dynamic = "force-dynamic";

export default async function WpSignInPage() {
  const pressed = pressedHere((await cookies()).get(DOOR_BIND_COOKIE)?.value, (await headers()).get("sec-fetch-site"));
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 100, background: "var(--body-bg)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <WpSignIn pressed={pressed} />
    </div>
  );
}
