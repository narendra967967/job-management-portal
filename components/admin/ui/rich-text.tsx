"use client";

// Admin-only minimal rich-text editor (bold / italic / bulleted / numbered list).
// Stores HTML. Uses document.execCommand — deprecated but universally supported and
// fine for an internal admin field. Sanitize the HTML server-side when persisted.

import { useEffect, useRef } from "react";
import { Bold, Italic, List, ListOrdered } from "lucide-react";
import { cn } from "@/lib/utils";

function ToolBtn({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      // onMouseDown (not onClick) so the editor keeps its selection when the button is pressed.
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      aria-label={label}
      title={label}
      className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-4"
    >
      {children}
    </button>
  );
}

export function RichText({
  value,
  onChange,
  placeholder,
  className,
  editorClassName,
  ariaLabel,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** Extra classes for the whole box (toolbar and editor), e.g. to fill a window. */
  className?: string;
  /** Extra classes for the editable area (e.g. a taller, scrolling notepad). */
  editorClassName?: string;
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Sync external value in without clobbering the caret while typing.
  useEffect(() => {
    const el = ref.current;
    if (el && el.innerHTML !== value) el.innerHTML = value || "";
  }, [value]);

  function emit() {
    onChange(ref.current?.innerHTML ?? "");
  }
  function exec(cmd: string) {
    // The editor's own document: it may be in a popped-out window.
    (ref.current?.ownerDocument ?? document).execCommand(cmd, false);
    ref.current?.focus();
    emit();
  }

  return (
    <div className={cn("rounded-lg border border-input bg-transparent focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30", className)}>
      <div className="flex items-center gap-0.5 border-b border-input p-1">
        <ToolBtn onClick={() => exec("bold")} label="Bold"><Bold /></ToolBtn>
        <ToolBtn onClick={() => exec("italic")} label="Italic"><Italic /></ToolBtn>
        <span className="mx-1 h-4 w-px bg-border" />
        <ToolBtn onClick={() => exec("insertUnorderedList")} label="Bulleted list"><List /></ToolBtn>
        <ToolBtn onClick={() => exec("insertOrderedList")} label="Numbered list"><ListOrdered /></ToolBtn>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={emit}
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        data-placeholder={placeholder}
        className={cn(
          "min-h-20 px-3 py-2 text-sm outline-none",
          "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_b]:font-semibold [&_strong]:font-semibold",
          "empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]",
          editorClassName,
        )}
      />
    </div>
  );
}
