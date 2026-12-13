"use client";

// Interview settings → Conversation mode: whether AI interviews are spoken, and
// how. Off, they're typed. Candidates only ever pick a voice from the ones ticked
// here; the provider, pace and timing are the admin's.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Play, Square, TriangleAlert } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { Field, SubHead } from "@/components/admin/settings/form-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { loadVoice, onVoiceChange, sayNaturally, stopVoice, voiceProgress, voiceState, whenReady } from "@/components/mock-interviews/talk/natural-voice";
import { removeVoiceKeyAction, saveVoiceKeyAction } from "@/actions/admin-mock-interviews";
import { COUNTDOWN_RANGE, INTERVIEWER_VOICES, PACES, SILENCE_RANGE, VOICE_PROVIDERS, paceOf, sampleText, speedOf, type InterviewerVoice, type TalkSettings, type VoiceKeyStatus } from "@/lib/mock-interviews/voices";
import { cn } from "@/lib/utils";

const within = (n: number, [min, max]: readonly [number, number]) => Number.isInteger(n) && n >= min && n <= max;

/** Why it can't be saved yet, if it can't. */
export function talkError(t: TalkSettings, keys: Record<string, VoiceKeyStatus>): string | undefined {
  if (!t.on) return undefined;
  if (keys[t.provider] && !keys[t.provider].last4) return "Save the provider's API key first.";
  if (!t.voices.length) return "Offer at least one voice.";
  if (!within(t.silenceSec, SILENCE_RANGE)) return `The pause before sending is ${SILENCE_RANGE[0]} to ${SILENCE_RANGE[1]} seconds.`;
  if (!within(t.countdownSec, COUNTDOWN_RANGE)) return `The countdown is ${COUNTDOWN_RANGE[0]} to ${COUNTDOWN_RANGE[1]} seconds.`;
}

export function ConversationSettings({
  talk,
  onChange,
  keys,
  onKeys,
  save,
}: {
  talk: TalkSettings;
  onChange: (t: TalkSettings) => void;
  /** Voice services' keys (last 4 characters) and prices, by provider. */
  keys: Record<string, VoiceKeyStatus>;
  onKeys: (k: Record<string, VoiceKeyStatus>) => void;
  save: ReactNode;
}) {
  const patch = (p: Partial<TalkSettings>) => onChange({ ...talk, ...p });
  const provider = VOICE_PROVIDERS.find((p) => p.id === talk.provider) ?? VOICE_PROVIDERS[0];
  const list = INTERVIEWER_VOICES.filter((v) => v.provider === provider.id);

  function offer(id: string, on: boolean) {
    // Kept in the list's own order, so the dropdown doesn't depend on the order of ticking.
    const voices = list.map((v) => v.id).filter((v) => (v === id ? on : talk.voices.includes(v)));
    patch({ voices, defaultVoice: voices.includes(talk.defaultVoice) ? talk.defaultVoice : (voices[0] ?? talk.defaultVoice) });
  }

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-1.5 text-base font-semibold">
          Conversation mode
          <InfoTip label="About Conversation mode">
            On: the interviewer speaks and the candidate answers out loud, with a box to type in as well. Off: questions are shown and answers are typed. Phones and browsers that can&apos;t do it
            are always typed. An interview already under way changes the next time its page opens.
          </InfoTip>
        </h2>
        <Choice label="Conversation mode" value={talk.on ? "on" : "off"} onChange={(v) => patch({ on: v === "on" })} options={[{ id: "on", label: "On" }, { id: "off", label: "Off" }]} />
      </div>

      {talk.on && (
        <>
          <SubHead>Voice provider</SubHead>
          <div role="radiogroup" aria-label="Voice provider" className="grid gap-2 sm:grid-cols-2">
            {VOICE_PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={talk.provider === p.id}
                disabled={!p.ready}
                onClick={() => {
                  if (p.id === talk.provider) return;
                  patch({ provider: p.id, voices: p.starts, defaultVoice: p.starts[0] ?? "" });
                }}
                className={cn(
                  "rounded-xl border p-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60",
                  talk.provider === p.id ? "border-primary bg-primary/5" : "hover:bg-muted/50",
                )}
              >
                <span className="flex items-center justify-between gap-2 font-medium">
                  {p.name}
                  {!p.ready && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Not connected yet</span>}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{p.about}</span>
              </button>
            ))}
          </div>
          {provider.warning && (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
              {provider.warning}
            </p>
          )}

          {provider.where === "service" && keys[provider.id] && (
            <ServiceKey key={provider.id} id={provider.id} name={provider.name} status={keys[provider.id]} onStatus={(st) => onKeys({ ...keys, [provider.id]: st })} />
          )}

          <SubHead>Voices candidates can pick</SubHead>
          <VoiceList list={list} talk={talk} onOffer={offer} onDefault={(id) => patch({ defaultVoice: id })} />

          <SubHead>Pace</SubHead>
          <Choice label="Pace" value={talk.pace} onChange={(pace) => patch({ pace: paceOf(pace).id })} options={PACES} />

          <SubHead>Sending an answer</SubHead>
          <div className="grid gap-4 sm:grid-cols-2">
            <Seconds label="Pause before the countdown" hint="Too short cuts off people who stop to think." value={talk.silenceSec} range={SILENCE_RANGE} onChange={(silenceSec) => patch({ silenceSec })} />
            <Seconds label="Countdown" hint="Talking again cancels it. 0 sends right after the pause." value={talk.countdownSec} range={COUNTDOWN_RANGE} onChange={(countdownSec) => patch({ countdownSec })} />
          </div>
        </>
      )}
      {save}
    </section>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (id: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-muted/70 p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "min-h-11 rounded-md px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-8",
            value !== o.id ? "text-muted-foreground hover:text-foreground" : o.id === "on" ? "bg-emerald-600 text-white" : "bg-card text-foreground shadow-sm",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Seconds({ label, hint, value, range, onChange }: { label: string; hint: string; value: number; range: readonly [number, number]; onChange: (n: number) => void }) {
  const bad = !within(value, range);
  return (
    <Field label={label} hint={bad ? `${range[0]} to ${range[1]}, whole seconds` : hint}>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={range[0]}
          max={range[1]}
          step={1}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
          aria-invalid={bad}
          className="h-11 w-24 sm:h-9"
        />
        <span className="text-sm text-muted-foreground">seconds</span>
      </div>
    </Field>
  );
}

/** A voice service's API key and price. Saved on its own, because the voices can't be heard without it. */
function ServiceKey({ id, name, status, onStatus }: { id: string; name: string; status: VoiceKeyStatus; onStatus: (s: VoiceKeyStatus) => void }) {
  const [key, setKey] = useState("");
  const [price, setPrice] = useState(status.pricePer1kPaise / 100);
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState(false);
  const badPrice = !Number.isFinite(price) || price < 0 || price > 1000;
  const changed = key.trim() !== "" || Math.round(price * 100) !== status.pricePer1kPaise;

  async function saveKey() {
    setBusy(true);
    try {
      const r = await saveVoiceKeyAction({ provider: id, key: key.trim(), pricePer1kPaise: Math.round(price * 100) });
      if (!r.ok) return toast.error("Not saved", r.error);
      onStatus(r.status);
      setKey("");
      toast.success(key.trim() ? "Key saved and working" : "Price saved");
    } catch {
      toast.error("Not saved", "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function drop() {
    setRemove(false);
    const r = await removeVoiceKeyAction(id).catch(() => null);
    if (!r?.ok) return toast.error("Not removed", r?.error ?? "Something went wrong. Try again.");
    onStatus({ ...status, last4: null });
    toast.success("Key removed");
  }

  return (
    <div className="mt-3 rounded-xl border p-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`${name} API key`} hint={status.last4 ? `Saved, ending in ${status.last4}. Paste a new one to replace it.` : "From your account's API keys page. It's tried before it's saved."}>
          <Input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder={status.last4 ? `••••••••${status.last4}` : "Paste the key"} className="h-11 sm:h-9" />
        </Field>
        <Field label="Price per 1,000 characters (₹)" hint={badPrice ? "Between 0 and 1,000" : "Before GST. Used to work out each interview's cost."}>
          <Input type="number" min={0} max={1000} step={0.05} value={Number.isFinite(price) ? price : ""} onChange={(e) => setPrice(e.target.value === "" ? NaN : Number(e.target.value))} aria-invalid={badPrice} className="h-11 w-28 sm:h-9" />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" className="h-11 sm:h-8" onClick={() => void saveKey()} disabled={busy || badPrice || !changed || (!key.trim() && !status.last4)}>
          {busy ? "Checking the key…" : "Save key and price"}
        </Button>
        {status.last4 && (
          <Button size="sm" variant="outline" className="h-11 sm:h-8" onClick={() => setRemove(true)} disabled={busy}>
            Remove key
          </Button>
        )}
      </div>
      <ConfirmDialog open={remove} onOpenChange={setRemove} title={`Remove the ${name} key?`} description={`Its voices stop working until you add a key again.`} confirmLabel="Remove key" onConfirm={() => void drop()} />
    </div>
  );
}

function VoiceList({ list, talk, onOffer, onDefault }: { list: InterviewerVoice[]; talk: TalkSettings; onOffer: (id: string, on: boolean) => void; onDefault: (id: string) => void }) {
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);
  useEffect(() => onVoiceChange(() => setLoading(voiceState() === "loading" ? voiceProgress() : null)), []);
  useEffect(
    () => () => {
      turn.current++;
      stopVoice();
    },
    [],
  );

  async function listen(v: InterviewerVoice) {
    const mine = ++turn.current;
    stopVoice();
    if (playing === v.id) return setPlaying(null);
    setPlaying(v.id);
    setFailed(false);
    if (!v.service) loadVoice();
    const ready = v.service ? true : await whenReady(180_000);
    const ok = ready && turn.current === mine ? await sayNaturally(sampleText(v, "question"), v, speedOf(v.provider, talk.pace), { sample: "question", pace: talk.pace }, () => {}) : voiceState();
    if (turn.current !== mine) return;
    setPlaying(null);
    setFailed(ok === "failed");
  }

  return (
    <>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-2 py-2 font-medium first:pl-3 sm:px-3">Offer</th>
              <th className="px-2 py-2 font-medium first:pl-3 sm:px-3">Name</th>
              <th className="px-2 py-2 font-medium first:pl-3 sm:px-3">Picked first</th>
              <th className="py-2 pr-3 pl-2 text-right font-medium">Sample</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((v) => {
              const on = talk.voices.includes(v.id);
              return (
                <tr key={v.id}>
                  <td className="pl-3">
                    <label className="flex size-11 cursor-pointer items-center sm:size-9">
                      <input type="checkbox" checked={on} onChange={(e) => onOffer(v.id, e.target.checked)} aria-label={`Offer ${v.name}`} className="size-4 cursor-pointer accent-primary" />
                    </label>
                  </td>
                  <td className="px-2 py-1 sm:px-3">
                    {v.name} <span className="text-xs text-muted-foreground">{v.who}</span>
                  </td>
                  <td className="px-2 sm:px-3">
                    <label className={cn("flex size-11 items-center sm:size-9", on ? "cursor-pointer" : "opacity-40")}>
                      <input type="radio" name="first-voice" checked={on && talk.defaultVoice === v.id} disabled={!on} onChange={() => onDefault(v.id)} aria-label={`${v.name} is picked first`} className="size-4 accent-primary" />
                    </label>
                  </td>
                  <td className="py-1 pr-3 pl-2 text-right">
                    <Button variant="outline" size="sm" className="h-11 sm:h-8" onClick={() => void listen(v)} aria-label={playing === v.id ? `Stop ${v.name}` : `Listen to ${v.name}`}>
                      {playing === v.id && loading !== null ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : playing === v.id ? <Square className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
                      {playing === v.id && loading !== null ? `${loading}%` : <span className="max-sm:hidden">{playing === v.id ? "Stop" : "Listen"}</span>}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {list[0]?.service
            ? "The voice didn't play. Check the API key above and the credits in the provider's account."
            : "The voice didn't load. Check that this server has the voice files (the knowledge base article on AI mock interviews says how)."}{" "}
          Candidates hear their browser&apos;s own voice until then.
        </p>
      )}
    </>
  );
}
