export type ActionState = { ok?: boolean; error?: string; message?: string; at?: number } | null;

export const ok = (message?: string): ActionState => ({ ok: true, message, at: Date.now() });
export const fail = (error: string): ActionState => ({ ok: false, error, at: Date.now() });

// FormData helpers
export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
};
export const strs = (fd: FormData, k: string) => fd.getAll(k).filter((v): v is string => typeof v === "string" && v !== "");
export const int = (fd: FormData, k: string) => {
  const v = str(fd, k);
  if (v == null) return null;
  const n = parseInt(v.replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
};
export const bool = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return v === "on" || v === "true" || v === "1";
};
