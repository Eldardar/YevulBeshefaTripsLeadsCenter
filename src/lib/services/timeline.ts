import type { Prisma } from "@prisma/client";
import { db } from "../db";

export type LogInput = {
  customerId: string;
  inquiryId?: string | null;
  type: string;
  direction?: "IN" | "OUT" | null;
  callOutcome?: string | null;
  subject?: string | null;
  body?: string;
  meta?: Prisma.InputJsonValue;
  important?: boolean;
  automatic?: boolean;
  authorId?: string | null;
  externalId?: string | null;
  createdAt?: Date;
};

export function logInteraction(input: LogInput) {
  return db.interaction.create({
    data: {
      customerId: input.customerId,
      inquiryId: input.inquiryId ?? null,
      type: input.type,
      direction: input.direction ?? null,
      callOutcome: input.callOutcome ?? null,
      subject: input.subject ?? null,
      body: input.body ?? "",
      meta: input.meta,
      important: input.important ?? false,
      automatic: input.automatic ?? false,
      authorId: input.authorId ?? null,
      externalId: input.externalId ?? null,
      createdAt: input.createdAt,
    },
  });
}
