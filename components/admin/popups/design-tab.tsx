"use client";

// The popup editor's Design tab (docs/popups/plan.md). Only settings that do
// something for the chosen type are shown; the others keep their values.

import { useEffect, useRef, useState } from "react";
import { ImageDrop } from "@/components/admin/ui/image-drop";
import { Input } from "@/components/admin/ui/input";
import { Button } from "@/components/admin/ui/button";
import { PopupStage } from "@/components/admin/popups/popup-stage";
import { Choice, Color, Pair, Section, Slider } from "@/components/admin/popups/fields";
import { CORNERS, isBar, layoutOf, LAYOUTS, LAYOUTS_FOR, LIMITS, POPUP_TYPES, POSITIONS, type Layout, type PopupDesign, type Position } from "@/lib/popups/model";
import { PRESETS, type Preset } from "@/lib/popups/presets";
import { cn } from "@/lib/utils";

const IMAGE_MAX = 1024 * 1024;

type Part = { [K in keyof PopupDesign]: PopupDesign[K] extends object ? K : never }[keyof PopupDesign];

export function DesignTab({ design: d, onChange, onPreset, presetOpen }: { design: PopupDesign; onChange: (d: PopupDesign) => void; onPreset: (p: Preset) => void; presetOpen: boolean }) {
  const set = (patch: Partial<PopupDesign>) => onChange({ ...d, ...patch });
  const part = <K extends Part>(key: K, patch: Partial<PopupDesign[K]>) => onChange({ ...d, [key]: { ...(d[key] as object), ...patch } });
  const bar = isBar(d);
  const layout = layoutOf(d);
  const layouts = LAYOUTS_FOR[d.type];
  const boxed = d.type === "center" || d.type === "slide";

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Section title="Start from a design" open={presetOpen}>
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <div key={p.id} className="relative overflow-hidden rounded-lg border bg-background transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary hover:text-primary">
              {/* A picture of the design: its own buttons must not be reachable. */}
              <div inert aria-hidden className="pointer-events-none p-1.5">
                <PopupStage design={p.design} content={p.content} device="computer" play={-1} />
              </div>
              <p aria-hidden className="px-2 pb-2 text-xs font-medium">
                {p.name}
              </p>
              {/* Over the picture, not around it: a button can't hold other buttons. */}
              <button type="button" onClick={() => onPreset(p)} aria-label={`Use the design ${p.name}`} className="absolute inset-0 cursor-pointer outline-none" />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type and layout" open={!presetOpen}>
        <Choice label="Type" value={d.type} options={POPUP_TYPES} columns={2} onChange={(type) => {
            // Each type starts where it's expected: a slide-in in a corner, a center box in the center.
            const position: Position = type === d.type ? d.position : type === "slide" ? "br" : type === "center" ? "mc" : d.position;
            set({ type, position });
          }} />
        {layouts.length > 1 && <Choice label="Layout" value={layout} options={Object.fromEntries(layouts.map((l) => [l, LAYOUTS[l]])) as Partial<Record<Layout, string>>} columns={2} onChange={(l) => set({ layout: l })} />}
        {!bar && <Choice label="Text" value={d.align} options={{ left: "Left", center: "Centered" }} onChange={(align) => set({ align })} />}
      </Section>

      {layout !== "text" && (
        <Section title="Picture" open>
          <Picture design={d} layout={layout} onChange={(patch) => part("image", patch)} />
        </Section>
      )}

      {(boxed || d.type === "sheet") && (
        <Section title="Size and position">
          <Choice label="Width" value={d.size} options={{ sm: "Small", md: "Medium", lg: "Large", custom: "My own" }} onChange={(size) => set({ size })} />
          {d.size === "custom" && <Slider label="My width" value={d.width} range={LIMITS.width} step={10} onChange={(width) => set({ width })} />}
          {boxed && (
            <>
              <Place value={d.position} corners={d.type === "slide"} onChange={(position) => set({ position })} />
              <Slider label="Space from the edge" value={d.offset} range={LIMITS.offset} onChange={(offset) => set({ offset })} />
            </>
          )}
        </Section>
      )}

      <Section title="Box">
        <Choice label="Background" value={d.box.fill} options={{ color: "One color", gradient: "Gradient" }} onChange={(fill) => part("box", { fill })} />
        {d.box.fill === "gradient" ? (
          <>
            <Pair>
              <Color label="From" value={d.box.color} onChange={(color) => part("box", { color })} />
              <Color label="To" value={d.box.color2} onChange={(color2) => part("box", { color2 })} />
            </Pair>
            <Slider label="Direction" value={d.box.angle} range={LIMITS.angle} step={15} suffix="°" onChange={(angle) => part("box", { angle })} />
          </>
        ) : (
          <Color label="Color" value={d.box.color} onChange={(color) => part("box", { color })} />
        )}
        <Slider label="Space inside" value={d.box.padding} range={LIMITS.padding} onChange={(padding) => part("box", { padding })} />
        {!bar && <Slider label="Rounded corners" value={d.box.radius} range={LIMITS.radius} onChange={(radius) => part("box", { radius })} />}
        <Slider label="Border" value={d.box.borderWidth} range={LIMITS.borderWidth} onChange={(borderWidth) => part("box", { borderWidth })} />
        {d.box.borderWidth > 0 && <Color label="Border color" value={d.box.borderColor} onChange={(borderColor) => part("box", { borderColor })} />}
        <Choice label="Shadow" value={d.box.shadow} options={{ none: "None", soft: "Soft", strong: "Strong" }} onChange={(shadow) => part("box", { shadow })} />
      </Section>

      <Section title="Text">
        <Slider label="Heading size" value={d.heading.size} range={LIMITS.headingSize} onChange={(size) => part("heading", { size })} />
        <Slider label="Text size" value={d.text.size} range={LIMITS.textSize} onChange={(size) => part("text", { size })} />
        <Pair>
          <Color label="Heading color" value={d.heading.color} onChange={(color) => part("heading", { color })} />
          <Color label="Text color" value={d.text.color} onChange={(color) => part("text", { color })} />
        </Pair>
      </Section>

      <Section title="Buttons">
        <Pair>
          <Color label="Button" value={d.button.color} onChange={(color) => part("button", { color })} />
          <Color label="Its text" value={d.button.textColor} onChange={(textColor) => part("button", { textColor })} />
        </Pair>
        <Choice label="Size" value={d.button.size} options={{ sm: "Small", md: "Medium", lg: "Large" }} onChange={(size) => part("button", { size })} />
        <Slider label="Rounded corners" value={d.button.radius} range={LIMITS.buttonRadius} onChange={(radius) => part("button", { radius })} />
        {!bar && <Choice label="Width" value={d.button.full ? "full" : "fit"} options={{ fit: "Fits its text", full: "Full width" }} onChange={(v) => part("button", { full: v === "full" })} />}
        <Choice label="Second button" value={d.second.style} options={{ text: "Text only", outline: "Outline" }} onChange={(style) => part("second", { style })} />
        <Color label="Second button color" value={d.second.color} onChange={(color) => part("second", { color })} />
      </Section>

      <Section title="Close button">
        <Choice label="Side" value={d.close.side} options={{ left: "Left", right: "Right" }} onChange={(side) => part("close", { side })} />
        {!bar && <Choice label="Place" value={d.close.place} options={{ inside: "In the box", outside: "Above the box" }} onChange={(place) => part("close", { place })} />}
        <Choice label="Style" value={d.close.style} options={{ plain: "Plain", circle: "White circle" }} onChange={(style) => part("close", { style })} />
        <Slider label="Size" value={d.close.size} range={LIMITS.closeSize} onChange={(size) => part("close", { size })} />
        {d.close.style === "plain" && <Color label="Color" value={d.close.color} onChange={(color) => part("close", { color })} />}
      </Section>

      <Section title="Behind the popup">
        <Choice label="The page gets" value={d.backdrop.kind} options={{ dark: "Darker", light: "Lighter", blur: "Blurred", none: "Nothing" }} onChange={(kind) => part("backdrop", { kind })} />
        {d.backdrop.kind !== "none" && <Slider label="How much" value={d.backdrop.strength} range={LIMITS.strength} step={5} suffix="%" onChange={(strength) => part("backdrop", { strength })} />}
      </Section>

      <Section title="Movement">
        <Choice label="How it opens" value={d.motion.kind} options={{ fade: "Fade", slide: "Slide", zoom: "Zoom", none: "None" }} onChange={(kind) => part("motion", { kind })} />
        {d.motion.kind !== "none" && <Slider label="How long it takes" value={d.motion.ms} range={LIMITS.ms} step={50} suffix=" ms" onChange={(ms) => part("motion", { ms })} />}
      </Section>

      <Section title="On phones">
        <Choice label="Type" value={d.phone.type} options={{ sheet: POPUP_TYPES.sheet, "top-bar": POPUP_TYPES["top-bar"], "bottom-bar": POPUP_TYPES["bottom-bar"], center: POPUP_TYPES.center }} columns={2} onChange={(type) => part("phone", { type })} />
        {d.phone.type === "center" && (
          <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Google may rank a public page lower if a popup covers it on phones. A bottom sheet or a bar is safer there.
          </p>
        )}
        {layout !== "text" && !isBar({ type: d.phone.type }) && <Choice label="Picture" value={d.phone.image ? "yes" : "no"} options={{ yes: "Show", no: "Hide" }} onChange={(v) => part("phone", { image: v === "yes" })} />}
        <Slider label="Heading size" value={d.phone.headingSize} range={LIMITS.headingSize} onChange={(headingSize) => part("phone", { headingSize })} />
      </Section>
    </div>
  );
}

/** The nine places, as a small map of the screen. A corner slide-in uses only the corners. */
function Place({ value, corners, onChange }: { value: Position; corners: boolean; onChange: (p: Position) => void }) {
  return (
    <div className="space-y-1.5">
      <span id="popup-place" className="text-xs text-muted-foreground">
        Position: {POSITIONS[value]}
      </span>
      <div role="radiogroup" aria-labelledby="popup-place" className="grid w-44 grid-cols-3 gap-1 rounded-lg border bg-muted/40 p-1.5">
        {(Object.keys(POSITIONS) as Position[]).map((p) => {
          const off = corners && !CORNERS.includes(p);
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={value === p}
              aria-label={POSITIONS[p]}
              title={POSITIONS[p]}
              disabled={off}
              onClick={() => onChange(p)}
              className={cn(
                "h-11 rounded-md border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-25 sm:h-8",
                value === p ? "border-primary bg-primary" : "bg-background enabled:hover:border-primary",
              )}
            />
          );
        })}
      </div>
    </div>
  );
}

function Picture({ design: d, layout, onChange }: { design: PopupDesign; layout: Layout; onChange: (p: Partial<PopupDesign["image"]>) => void }) {
  const [file, setFile] = useState<File | null>(null);
  // Local addresses made here are let go when the editor closes, not before: the preview uses them.
  const made = useRef<string[]>([]);
  useEffect(() => {
    const list = made.current;
    return () => list.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  function choose(f: File | null) {
    setFile(f);
    if (!f) return onChange({ url: "" });
    const url = URL.createObjectURL(f);
    made.current.push(url);
    onChange({ url });
  }

  return (
    <>
      {d.image.url && !file ? (
        <Button type="button" variant="outline" onClick={() => onChange({ url: "" })}>
          Remove the picture
        </Button>
      ) : (
        <ImageDrop id="popup-picture" file={file} onFile={choose} maxBytes={IMAGE_MAX} maxLabel="1 MB" label="Choose the popup's picture" />
      )}
      <label className="block space-y-1.5">
        <span className="text-xs text-muted-foreground">What&apos;s in the picture, for people who can&apos;t see it</span>
        <Input value={d.image.alt} onChange={(e) => onChange({ alt: e.target.value })} maxLength={150} placeholder="A student in a video interview" className="h-11 sm:h-9" />
      </label>
      {layout === "image-bg" ? (
        <Slider label="Darken the picture" value={d.image.shade} range={LIMITS.shade} step={5} suffix="%" onChange={(shade) => onChange({ shade })} />
      ) : (
        <Slider label={layout === "image-top" ? "Height" : "Smallest height"} value={d.image.height} range={LIMITS.imageHeight} step={10} onChange={(height) => onChange({ height })} />
      )}
    </>
  );
}
