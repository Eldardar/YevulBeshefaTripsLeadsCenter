"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { fail, str, type ActionState } from "@/lib/action";
import { originOf } from "@/lib/oauth-http";
import { issueCode, OAuthError, parseAuthorize, type AuthorizeRequest } from "@/lib/services/oauth";

/** The admin's answer on the approval screen: back to the connector with a code, or with access_denied. */
export async function answerConnector(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  let req: AuthorizeRequest;
  try {
    req = await parseAuthorize(new URLSearchParams(str(fd, "request") ?? ""));
  } catch (e) {
    if (e instanceof OAuthError) return fail(e.message);
    throw e;
  }
  const target = new URL(req.redirectUri);
  if (str(fd, "decision") === "approve") target.searchParams.set("code", await issueCode(user.id, req));
  else target.searchParams.set("error", "access_denied");
  if (req.state !== null) target.searchParams.set("state", req.state);
  target.searchParams.set("iss", originOf(await headers()));
  redirect(target.href);
}
