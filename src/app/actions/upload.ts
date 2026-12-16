"use server";

import { revalidatePath } from "next/cache";
import { fail, int, ok, str, type ActionState } from "@/lib/action";
import { rateLimited } from "@/lib/rate-limit";
import { saveCustomerDocument } from "@/lib/services/documents";

const MAX_PER_LINK = 60;

/** Public: a customer sends one file through their personal link. The token is the only access check. */
export async function submitCustomerDocument(fd: FormData): Promise<ActionState> {
  const token = str(fd, "token") ?? "";
  const file = fd.get("file");
  if (!(file instanceof File)) return fail("יש לבחור קובץ");
  if (rateLimited(`upload:${token}`, MAX_PER_LINK)) return fail("הועלו הרבה קבצים ברצף. נסו שוב בעוד כמה דקות");
  try {
    const error = await saveCustomerDocument({ token, kind: str(fd, "kind") ?? "", travelerNo: int(fd, "traveler"), file });
    if (error) return fail(error);
  } catch (e) {
    console.error("customer upload failed", e);
    return fail("אירעה שגיאה, נסו שוב או כתבו לנו");
  }
  revalidatePath(`/upload/${token}`);
  return ok();
}
