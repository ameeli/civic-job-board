import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { EMAIL_NOT_ALLOWED, getAllowedSession } from "@/lib/auth";
import { signInWithGoogle } from "../actions";
import { primaryButton } from "../button";
import { Notice } from "../notice";

export const metadata: Metadata = { title: "Sign in · Civic Job Board" };

// Better Auth redirects here with `?error=<code>` when sign-in fails.
function errorMessage(code: string | undefined): string | null {
  if (!code) {
    return null;
  }
  if (code === EMAIL_NOT_ALLOWED) {
    return "That Google account is not allowed to sign in. This job board only accepts its owner's account.";
  }
  if (code === "access_denied") {
    return "Google sign-in was cancelled.";
  }
  return "Sign-in did not finish. Please try again.";
}

export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in">) {
  if (await getAllowedSession(await headers())) {
    redirect("/");
  }

  const { error } = await searchParams;
  const message = errorMessage(typeof error === "string" ? error : undefined);

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-8">
      <div className="grid w-full max-w-100 gap-6 rounded-[14px] border border-line bg-surface px-7 py-8 shadow-card max-sm:px-5 max-sm:py-7">
        <div className="grid gap-2">
          <h1 className="text-32">Civic Job Board</h1>
          <p className="text-ink-muted">
            One inbox for civic tech and{" "}
            <span className="whitespace-nowrap">tech-for-good</span> jobs.
          </p>
        </div>
        {message && (
          <Notice tone="danger" role="alert">
            <p>{message}</p>
          </Notice>
        )}
        <form action={signInWithGoogle}>
          <button type="submit" className={`${primaryButton} w-full`}>
            Sign in with Google
          </button>
        </form>
        <p className="text-14 text-ink-muted">Private board: only the owner can sign in.</p>
      </div>
    </main>
  );
}
