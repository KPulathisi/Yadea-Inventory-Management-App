"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useCanEdit } from "@/components/app/role-context";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/types";
import { deleteJob, reopenJob } from "./actions";

function ConfirmButton({
  icon,
  label,
  title,
  description,
  confirmLabel,
  destructive,
  run,
  onDone,
}: {
  icon: React.ReactNode;
  label: string;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  run: () => Promise<ActionResult>;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button variant="outline" className="h-10" onClick={() => setOpen(true)}>
        {icon} {label}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button
              variant={destructive ? "destructive" : "default"}
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const res = await run();
                  if (!res.ok) {
                    toast.error(res.error);
                    return;
                  }
                  setOpen(false);
                  onDone();
                })
              }
            >
              {pending ? "Working…" : confirmLabel}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function JobActions({ id, completed }: { id: string; completed: boolean }) {
  const router = useRouter();
  const canEdit = useCanEdit();
  if (!canEdit) return null;
  return (
    <>
      {completed && (
        <ConfirmButton
          icon={<RotateCcw />}
          label="Reopen"
          title="Reopen this job?"
          description="The parts go back into stock and the job leaves the reports until you complete it again."
          confirmLabel="Reopen job"
          run={() => reopenJob(id)}
          onDone={() => {
            toast.success("Job reopened");
            router.refresh();
          }}
        />
      )}
      <ConfirmButton
        icon={<Trash2 />}
        label="Delete"
        title="Delete this job?"
        description={
          completed
            ? "The parts go back into stock and the job is removed from reports. This cannot be undone."
            : "The job and any advance recorded on it are removed. This cannot be undone."
        }
        confirmLabel="Delete job"
        destructive
        run={() => deleteJob(id)}
        onDone={() => {
          toast.success("Job deleted");
          router.push("/jobs");
        }}
      />
    </>
  );
}
