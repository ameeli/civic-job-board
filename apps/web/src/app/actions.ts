"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAllowedSession, getAuth } from "@/lib/auth";
import { loadCompanyProfile, type CompanyProfileResult } from "@/lib/company-profile";
import { getDb } from "@/lib/db";

export async function signInWithGoogle(): Promise<void> {
  const { url } = await getAuth().api.signInSocial({
    body: {
      provider: "google",
      callbackURL: "/",
      errorCallbackURL: "/sign-in",
    },
    headers: await headers(),
  });
  if (!url) {
    throw new Error("Better Auth returned no Google sign-in URL");
  }
  redirect(url);
}

export async function signOut(): Promise<void> {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/sign-in");
}

/** The Company tab's profile for a job's employer, generating and caching it on first open. */
export async function loadCompanyProfileAction(jobId: string): Promise<CompanyProfileResult> {
  // The proxy already requires a session for the page; server actions check it themselves.
  if (!await getAllowedSession(await headers())) {
    throw new Error("Not signed in");
  }
  if (typeof jobId !== "string") return { status: "not-found" };
  return loadCompanyProfile(getDb(), jobId);
}
