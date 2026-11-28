"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ActionState } from "@/lib/action";
import { cx } from "./ui";

export type KanbanCard = {
  id: string;
  customerId: string;
  name: string;
  status: string;
  statusLabel: string;
  owner: string | null;
  trips: string;
  ageDays: number;
  nextTask: string | null;
  overdue: boolean;
};

export type KanbanColumn = { key: string; label: string; hint: string; color: string; firstStatus: string; cards: KanbanCard[]; total: number };

const HEAD: Record<string, string> = {
  sky: "border-sky-400 bg-sky-50",
  amber: "border-amber-400 bg-amber-50",
  emerald: "border-emerald-400 bg-emerald-50",
  zinc: "border-zinc-400 bg-zinc-100",
};

export function Kanban({ columns, move }: { columns: KanbanColumn[]; move: (prev: ActionState, fd: FormData) => Promise<ActionState> }) {
  const router = useRouter();
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dragRef = useRef<string | null>(null);

  const drop = (col: KanbanColumn, e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer?.getData("text/plain") || dragRef.current;
    dragRef.current = null;
    setOver(null);
    setDragging(null);
    if (!id) return;
    const fd = new FormData();
    fd.set("inquiryId", id);
    fd.set("status", col.firstStatus);
    start(async () => {
      await move(null, fd);
      router.refresh();
    });
  };

  return (
    <div className={cx("grid gap-3 lg:grid-cols-4", pending && "opacity-70")}>
      {columns.map((col) => (
        <div
          key={col.key}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(col.key);
          }}
          onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
          onDrop={(e) => drop(col, e)}
          className={cx("flex min-h-64 flex-col rounded-xl bg-zinc-100/70 p-2 transition", over === col.key && "ring-2 ring-brand-400")}
        >
          <div className={cx("mb-2 rounded-lg border-t-4 px-3 py-2", HEAD[col.color])}>
            <div className="flex items-center justify-between">
              <span className="font-semibold">{col.label}</span>
              <span className="rounded-full bg-white px-2 text-xs font-bold">{col.total}</span>
            </div>
            <div className="text-xs text-zinc-500">{col.hint}</div>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto" style={{ maxHeight: "70vh" }}>
            {col.cards.map((c) => (
              <div
                key={c.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", c.id);
                  e.dataTransfer.effectAllowed = "move";
                  dragRef.current = c.id;
                  setDragging(c.id);
                }}
                onDragEnd={() => setDragging(null)}
                className={cx("cursor-grab rounded-lg border bg-white p-2.5 shadow-xs hover:shadow-sm", dragging === c.id && "opacity-40", c.overdue ? "border-red-300" : "border-zinc-200")}
              >
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/customers/${c.customerId}`} className="text-sm font-semibold link">{c.name}</Link>
                  <span className="text-[11px] text-zinc-400 whitespace-nowrap">{c.ageDays} ימים</span>
                </div>
                <div className="mt-1 text-xs font-medium text-zinc-700">{c.statusLabel}</div>
                {c.trips && <div className="mt-1 truncate text-xs text-zinc-500">{c.trips}</div>}
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-500">
                  <span>{c.owner ?? "ללא נציג"}</span>
                  {c.nextTask && <span className={c.overdue ? "font-semibold text-red-600" : ""}>⏰ {c.nextTask}</span>}
                </div>
              </div>
            ))}
            {col.total > col.cards.length && <div className="p-2 text-center text-xs text-zinc-500">ועוד {col.total - col.cards.length}…</div>}
          </div>
        </div>
      ))}
    </div>
  );
}
