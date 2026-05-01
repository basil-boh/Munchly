"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { submitReport, type ReportTargetType } from "@/lib/api";

const TARGET_LABEL: Record<ReportTargetType, string> = {
  profile: "this user",
  listing: "this listing",
  store: "this store",
  message: "this message",
  order: "this order",
};

const QUICK_REASONS = [
  "Inappropriate content",
  "Looks like a scam",
  "Misleading description",
  "Food safety concern",
  "Harassment or abuse",
];

export function ReportButton({
  targetType,
  targetId,
  className,
}: {
  targetType: ReportTargetType;
  targetId: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit() {
    if (!reason.trim()) {
      setError("Please describe what is wrong.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setError("Please sign in to submit a report.");
        return;
      }
      await submitReport({
        reporter_id: user.id,
        target_type: targetType,
        target_id: targetId,
        reason,
      });
      setDone(true);
      setReason("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function handleClose(o: boolean) {
    if (busy) return;
    setOpen(o);
    if (!o) {
      // reset for next time
      setTimeout(() => {
        setReason("");
        setError(null);
        setDone(false);
      }, 200);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ||
          "inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-foreground transition-colors cursor-pointer"
        }
      >
        <Flag className="h-3.5 w-3.5" />
        Report {TARGET_LABEL[targetType]}
      </button>

      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report {TARGET_LABEL[targetType]}</DialogTitle>
            <DialogDescription>
              Reports are private. Our team reviews each one and decides what
              to do — we don&apos;t share who reported what.
            </DialogDescription>
          </DialogHeader>

          {done ? (
            <div className="rounded-md border border-success/40 bg-success/5 p-4 text-sm">
              Thanks — we&apos;ve recorded your report and the team will take a
              look.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {QUICK_REASONS.map((r) => {
                  const active = reason.startsWith(r);
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() =>
                        setReason(active ? "" : r + " — ")
                      }
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted hover:text-foreground"
                      }`}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">
                  What&apos;s wrong?
                </label>
                <Textarea
                  rows={5}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={2000}
                  placeholder="Add as much detail as you can — what happened, when, screenshots if you have them."
                />
                <div className="text-xs text-muted text-right">
                  {reason.length}/2000
                </div>
              </div>

              {error && (
                <p className="text-sm text-destructive">{error}</p>
              )}
            </div>
          )}

          <DialogFooter>
            {done ? (
              <Button onClick={() => handleClose(false)}>Done</Button>
            ) : (
              <>
                <Button
                  variant="ghost"
                  onClick={() => handleClose(false)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSubmit}
                  disabled={busy || !reason.trim()}
                >
                  {busy ? "Submitting…" : "Submit report"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
