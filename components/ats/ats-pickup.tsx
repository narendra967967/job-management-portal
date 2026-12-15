"use client";

// The first page after someone who checked a resume on the public page signs in:
// starts their report in the background. Rendered only when one is waiting.

import { useEffect, useRef } from "react";
import { pickUpAtsCheckAction } from "@/actions/ats-public";
import { atsChanged } from "@/components/ats/use-ats-menu";
import { toast } from "@/components/ui/toast";

export function AtsPickup() {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    pickUpAtsCheckAction()
      .then((r) => {
        if (r.started) atsChanged();
        else if (r.error) toast.info("Your resume wasn't checked", r.error);
      })
      .catch(() => {});
  }, []);
  return null;
}
