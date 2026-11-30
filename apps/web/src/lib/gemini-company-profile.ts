import {
  buildCompanyProfileRequest,
  COMPANY_PROFILE_MODEL,
  readCompanyProfileAnswer,
  type CompanyProfile,
  type CompanySource,
} from "@civic-job-board/core/company-profile";
import { errorMessage } from "./error-message";

const GEMINI_API = `https://generativelanguage.googleapis.com/v1beta/models/${COMPANY_PROFILE_MODEL}:generateContent`;
// A profile is a longer answer than a job's tags.
const GEMINI_TIMEOUT_MS = 45_000;

export type GeminiCompanyProfileResult =
  | { outcome: "answer"; profile: CompanyProfile }
  | { outcome: "unreadable" }
  | { outcome: "failed"; error: string; status: number | null };

/**
 * Asks Gemini for an employer's profile from numbered sources. A completed but unreadable
 * answer and a failed request (HTTP error, network, timeout, interrupted body) are told
 * apart; neither is a profile to keep.
 */
export async function requestGeminiCompanyProfile(
  apiKey: string, employerName: string, sources: CompanySource[],
): Promise<GeminiCompanyProfileResult> {
  try {
    const response = await fetch(GEMINI_API, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(buildCompanyProfileRequest(employerName, sources, new Date())),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { outcome: "failed", error: `Gemini: HTTP ${response.status}`, status: response.status };
    }
    const body = await response.text();
    let answer: unknown;
    try {
      answer = JSON.parse(body);
    } catch {
      return { outcome: "unreadable" };
    }
    const profile = readCompanyProfileAnswer(answer, sources);
    return profile ? { outcome: "answer", profile } : { outcome: "unreadable" };
  } catch (cause) {
    return { outcome: "failed", error: errorMessage(cause), status: null };
  }
}
