"use client";

// The admin dashboard: period switch, Needs attention, then the blocks in the
// admin's own order (BLOCKS in lib/admin/dashboard-model is the default). Edit
// dashboard lets them reorder and hide blocks.

import { useEffect, useRef, useState } from "react";
import { Check, LayoutGrid, RotateCcw } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { VizStyle } from "@/components/admin/ui/charts";
import { toast } from "@/components/admin/ui/toast";
import { InfoTip } from "@/components/ui/info-tip";
import { saveDashboardLayoutAction } from "@/actions/admin-dashboard";
import {
  BLOCKS,
  blockLabel,
  defaultLayout,
  isDefaultLayout,
  type BlockId,
  type BlockSize,
  type DashboardData,
  type DashboardLayout,
  type DayRange,
  type PeriodSel,
} from "@/lib/admin/dashboard-model";
import { cn } from "@/lib/utils";
import {
  ActiveUsersBlock,
  FunnelBlock,
  IncompleteOrdersBlock,
  NewUsersBlock,
  PaidUsersTile,
  PlansBlock,
  RevenueBlock,
  RevenueTile,
  SignedInTile,
  TotalUsersTile,
  type BlockProps,
} from "./blocks-growth";
import {
  BroadcastsBlock,
  EmailDeliveryBlock,
  ForwardingBlock,
  GmailBlock,
  RenewalsBlock,
  SupportBlock,
  SystemBlock,
} from "./blocks-ops";
import { EditableGrid, HiddenTray } from "./editable-grid";
import { InterviewActivityBlock, InterviewHealthBlock, InterviewMoneyBlock, InterviewSetupsBlock } from "./blocks-interviews";
import { NeedsAttention } from "./needs-attention";
import { PeriodSwitch } from "./period-switch";

const RENDER: Record<BlockId, (p: BlockProps) => React.ReactNode> = {
  "tile-users": TotalUsersTile,
  "tile-signed-in": SignedInTile,
  "tile-paid": PaidUsersTile,
  "tile-revenue": RevenueTile,
  "new-users": NewUsersBlock,
  plans: PlansBlock,
  revenue: RevenueBlock,
  "incomplete-orders": IncompleteOrdersBlock,
  "active-users": ActiveUsersBlock,
  funnel: FunnelBlock,
  support: SupportBlock,
  renewals: RenewalsBlock,
  forwarding: ForwardingBlock,
  "email-delivery": EmailDeliveryBlock,
  broadcasts: BroadcastsBlock,
  gmail: GmailBlock,
  interviews: InterviewActivityBlock,
  "interview-money": InterviewMoneyBlock,
  "interview-health": InterviewHealthBlock,
  "interview-setups": InterviewSetupsBlock,
  system: SystemBlock,
};

// Phone: one column. Tablet: tiles two to a row, everything else full width
// (the sidebar leaves ~500px). Small laptop: two to a row. Wide screens: each
// size is that many twelfths of the row. Blocks wrap in the admin's order and
// stretch to fill their row, so no order or hidden block leaves a gap.
const HALF_ROW = "basis-[calc(50%_-_0.5rem_-_1px)]";
const SPAN: Record<BlockSize, string> = {
  tile: `${HALF_ROW} xl:basis-[calc((100%_+_1rem)_*_3_/_12_-_1rem_-_1px)] xl:grow-[3]`,
  third: "basis-full lg:basis-[calc(50%_-_0.5rem_-_1px)] xl:basis-[calc((100%_+_1rem)_*_4_/_12_-_1rem_-_1px)] xl:grow-[4]",
  half: "basis-full xl:basis-[calc((100%_+_1rem)_*_6_/_12_-_1rem_-_1px)] xl:grow-[6]",
  wide: "basis-full xl:basis-[calc((100%_+_1rem)_*_8_/_12_-_1rem_-_1px)] xl:grow-[8]",
  full: "basis-full xl:grow-[12]",
};

const SIZE = Object.fromEntries(BLOCKS.map((b) => [b.id, b.size])) as Record<BlockId, BlockSize>;
// Under sm everything is one column.
const spanOf = (id: BlockId) => cn("grow max-sm:basis-full", SPAN[SIZE[id]]);

/** Blocks that only make sense in some setups. */
function shown(id: BlockId, data: DashboardData): boolean {
  if (id === "gmail") return data.gmail.enabled;
  return true;
}

// The layout is saved to the admin's account (one row per admin), so it follows
// them to any device. Moves come in bursts (arrow clicks), so saving waits a
// moment for the last one; Done and leaving the page save straight away.
const SAVE_DELAY_MS = 700;

function useLayoutSaver() {
  const pending = useRef<DashboardLayout | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const l = pending.current;
    pending.current = null;
    if (!l) return;
    saveDashboardLayoutAction({ order: l.order, hidden: l.hidden })
      .then((r) => {
        if (!r.ok) toast.error(r.error);
      })
      .catch(() => toast.error("Couldn't save your layout. Try again."));
  };
  const save = (l: DashboardLayout) => {
    pending.current = l;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  };
  // Save anything still waiting when the admin leaves the dashboard.
  useEffect(() => flush, []);
  return { save, flush };
}

export function DashboardView({
  data,
  sel,
  range: dayRange,
  timeZone,
  layout: initialLayout,
}: {
  data: DashboardData;
  sel: PeriodSel;
  /** The period as dates in the viewer's zone, worked out on the server (no server/browser drift). */
  range: DayRange;
  /** The zone the server counted in; the browser corrects it if it differs. */
  timeZone: string;
  layout: DashboardLayout;
}) {
  const range = { from: dayRange.from, to: dayRange.to };
  const [layout, setLayout] = useState(initialLayout);
  const [editing, setEditing] = useState(false);
  const saver = useLayoutSaver();
  const change = (next: DashboardLayout) => {
    setLayout(next);
    saver.save(next);
  };
  const visible = layout.order.filter((id) => shown(id, data) && !layout.hidden.includes(id));
  const hidden = layout.hidden.filter((id) => shown(id, data));
  const render = (id: BlockId) => {
    const Block = RENDER[id];
    return <Block data={data} range={range} />;
  };

  return (
    <div className="space-y-4">
      <VizStyle />
      <PeriodSwitch
        sel={sel}
        generatedAt={data.generatedAt}
        timeZone={timeZone}
        extra={
          !editing && (
            <Button variant="outline" size="sm" className="h-11 gap-1.5 sm:h-9" onClick={() => setEditing(true)}>
              <LayoutGrid className="size-4" aria-hidden />
              Edit dashboard
            </Button>
          )
        }
      />
      {editing && (
        <div className="sticky top-0 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card/95 px-3 py-2 shadow-sm backdrop-blur">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            Editing layout
            <InfoTip label="About editing the layout">
              Drag a block by its handle, or use the arrows. Hidden blocks wait at the bottom of the page. Needs attention always
              stays on top. Changes save as you go.
            </InfoTip>
          </p>
          <div className="ml-auto flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-11 gap-1.5 sm:h-9"
              disabled={isDefaultLayout(layout)}
              onClick={() => change(defaultLayout())}
            >
              <RotateCcw className="size-4" aria-hidden />
              Reset to default
            </Button>
            <Button
              size="sm"
              className="h-11 gap-1.5 sm:h-9"
              onClick={() => {
                saver.flush();
                setEditing(false);
              }}
            >
              <Check className="size-4" aria-hidden />
              Done
            </Button>
          </div>
        </div>
      )}
      <NeedsAttention items={data.attention} />
      {editing ? (
        <>
          <EditableGrid layout={layout} visible={visible} spanOf={spanOf} render={render} onChange={change} />
          <HiddenTray hidden={hidden} onShow={(id) => change({ ...layout, hidden: layout.hidden.filter((h) => h !== id) })} />
        </>
      ) : (
        <div className="flex flex-wrap gap-4">
          {visible.map((id) => (
            <section key={id} id={`block-${id}`} aria-label={blockLabel(id)} className={cn("min-w-0 scroll-mt-4", spanOf(id))}>
              {render(id)}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

