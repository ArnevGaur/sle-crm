import { ViewTransition } from "react";

/**
 * Templates remount on every navigation, so this ViewTransition sees each page
 * leave and arrive: a short fade out, then the new page fades in and settles.
 * The sidebar lives in the layout and stays put.
 */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page" exit="page" default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
