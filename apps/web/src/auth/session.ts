import type { Session, User } from "@factorypulse/shared";
import { create } from "zustand";

interface SessionState {
  /** "loading" until the first silent refresh has answered, so a page reload does not flash the login page. */
  status: "loading" | "signedIn" | "signedOut";
  user: User | null;
  /** In memory only. localStorage would hand it to any script that manages to run on the page. */
  accessToken: string | null;
  signIn: (session: Session) => void;
  signOut: () => void;
}

export const useSession = create<SessionState>()((set) => ({
  status: "loading",
  user: null,
  accessToken: null,
  signIn: ({ user, accessToken }) => set({ status: "signedIn", user, accessToken }),
  signOut: () => set({ status: "signedOut", user: null, accessToken: null }),
}));
