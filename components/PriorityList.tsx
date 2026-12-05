/**
 * components/PriorityList.tsx
 * Drag-and-drop sortable priority list for load lines.
 * Uses @dnd-kit/sortable with pointer + touch sensors.
 *
 * Each item shows the line name, current priority position, and a drag handle.
 * On drag-end, calls `onReorder(newOrder: number[])` with the new priority array
 * (1-based line IDs, from highest to lowest priority).
 */
"use client";

import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LineState } from "@/lib/types";

interface PriorityListProps {
  lines:     LineState[];
  priority:  number[];               // 1-based line IDs, index 0 = highest priority
  onReorder: (newOrder: number[]) => void;
  disabled?: boolean;
}

export function PriorityList({
  lines,
  priority,
  onReorder,
  disabled = false,
}: PriorityListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const lineMap = new Map(lines.map((l) => [l.id, l]));

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = priority.findIndex((id) => id === active.id);
    const newIndex = priority.findIndex((id) => id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    onReorder(arrayMove(priority, oldIndex, newIndex));
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={priority}
        strategy={verticalListSortingStrategy}
      >
        <ol
          aria-label="Load line priority — drag to reorder"
          className="space-y-2"
        >
          {priority.map((lineId, idx) => {
            const line = lineMap.get(lineId);
            return (
              <SortableItem
                key={lineId}
                id={lineId}
                name={line?.name ?? `Line ${lineId}`}
                isOn={line?.on ?? false}
                rank={idx + 1}
                totalCount={priority.length}
                disabled={disabled}
              />
            );
          })}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

// ─── Sortable item ────────────────────────────────────────────────────────────

interface SortableItemProps {
  id:         number;
  name:       string;
  isOn:       boolean;
  rank:       number;
  totalCount: number;
  disabled:   boolean;
}

function SortableItem({ id, name, isOn, rank, totalCount, disabled }: SortableItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });

  const style = {
    transform:  CSS.Transform.toString(transform),
    transition,
  };

  const isHighest = rank === 1;
  const isLowest  = rank === totalCount;

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5",
        "bg-white dark:bg-zinc-900 border transition-all shadow-sm",
        isHighest ? "border-emerald-500/40 dark:border-emerald-500/30" : "border-zinc-200 dark:border-zinc-800",
        "select-none touch-none",
        isDragging && "shadow-2xl shadow-zinc-900/20 opacity-80 z-50 border-emerald-500/60 ring-2 ring-emerald-500/20",
        disabled && "opacity-50",
      )}
      aria-label={`Priority ${rank}: ${name}`}
    >
      {/* Drag handle */}
      <button
        type="button"
        className={cn(
          "drag-handle shrink-0 rounded p-1 cursor-grab active:cursor-grabbing",
          "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300 transition-colors",
          disabled && "cursor-not-allowed",
        )}
        aria-label={`Drag handle for ${name}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={18} aria-hidden />
      </button>

      {/* Priority rank badge */}
      <span
        className={cn(
          "flex items-center justify-center w-6 h-6 rounded-full shrink-0",
          "text-[11px] font-bold",
          isHighest
            ? "bg-emerald-50 dark:bg-emerald-500/25 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30"
            : isLowest
            ? "bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30"
            : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400",
        )}
        aria-hidden
      >
        {rank}
      </span>

      {/* Line icon + name */}
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <Zap
          size={14}
          className={isOn ? "text-emerald-500 dark:text-emerald-400" : "text-zinc-400 dark:text-zinc-600"}
          aria-hidden
        />
        <span className="text-sm font-semibold truncate text-zinc-900 dark:text-zinc-100">{name}</span>
      </div>

      {/* Priority label */}
      <span
        className={cn(
          "text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 border",
          isHighest
            ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/20"
            : isLowest
            ? "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/20"
            : "text-zinc-500 border-zinc-200 dark:border-zinc-700"
        )}
      >
        {isHighest ? "Priority (Last to shed)" : isLowest ? "Normal (Sheds first)" : `P${rank}`}
      </span>
    </li>
  );
}
