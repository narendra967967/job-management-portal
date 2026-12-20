"use client";

// Interview settings → Conversation mode: whether AI interviews are spoken, and
// how. Off, they're typed. Candidates choose nothing here: the voice services
// stand in the order they're tried, and each interview gets one of the ticked
// voices at random (lib/mock-interviews/voice-service.ts).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Play, Square } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { Field, SubHead } from "@/components/admin/settings/form-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { sayNaturally, stopVoice } from "@/components/mock-interviews/talk/natural-voice";
import { removeVoiceKeyAction, saveVoiceKeyAction } from "@/actions/admin-mock-interviews";
import { aiReasonText } from "@/lib/central-ai-model";
import {
  activeServices,
  bitrateApplies,
  COUNTDOWN_RANGE,
  GNANI_SPEEDS,
  INTERVIEWER_VOICES,
  LOUDNESS_RANGE,
  MURF_RANGES,
  PROVIDER_SOUNDS,
  serviceError,
  SILENCE_RANGE,
  SOUND_BITRATES,
  SOUND_CODECS,
  SOUND_RANGES,
  SOUND_RATES,
  soundError,
  TOP_STREAM_RATE,
  voiceProvider,
  voiceProviderName,
  type GnaniSound,
  type InterviewerVoice,
  type MurfSound,
  type TalkSettings,
  type VoiceKeyStatus,
  type VoiceServiceSettings,
  type VoiceSound,
  type Who,
} from "@/lib/mock-interviews/voices";
import { cn } from "@/lib/utils";

const within = (n: number, [min, max]: readonly [number, number]) => Number.isInteger(n) && n >= min && n <= max;

/** Why it can't be saved yet, if it can't. */
export function talkError(t: TalkSettings, keys: Record<string, VoiceKeyStatus>): string | undefined {
  if (!t.on) return undefined;
  const used = activeServices(t);
  if (!used.length) return "Switch on at least one voice service.";
  for (const s of used) {
    if (!keys[s.id]?.last4) return `Save the ${voiceProviderName(s.id)} API key first.`;
    const wrong = serviceError(s);
    if (wrong) return wrong;
  }
  for (const s of t.services) if (s.id === "sarvam" && soundError(s.sound)) return soundError(s.sound);
  if (!within(t.silenceSec, SILENCE_RANGE)) return `The pause before sending is ${SILENCE_RANGE[0]} to ${SILENCE_RANGE[1]} seconds.`;
  if (!within(t.countdownSec, COUNTDOWN_RANGE)) return `The countdown is ${COUNTDOWN_RANGE[0]} to ${COUNTDOWN_RANGE[1]} seconds.`;
}

export function ConversationSettings({
  talk,
  kinds,
  onChange,
  keys,
  onKeys,
  use,
  save,
}: {
  talk: TalkSettings;
  /** The kinds of interview candidates can book. */
  kinds: string[];
  onChange: (t: TalkSettings) => void;
  /** Voice services' keys (last 4 characters) and prices, by provider. */
  keys: Record<string, VoiceKeyStatus>;
  onKeys: (k: Record<string, VoiceKeyStatus>) => void;
  /** This month's use and cost, under the services. */
  use?: ReactNode;
  save: ReactNode;
}) {
  const patch = (p: Partial<TalkSettings>) => onChange({ ...talk, ...p });
  const setService = (next: VoiceServiceSettings) => patch({ services: talk.services.map((s) => (s.id === next.id ? next : s)) });
  function move(from: number, to: number) {
    const services = [...talk.services];
    services.splice(to, 0, ...services.splice(from, 1));
    patch({ services });
  }
  function setWho(kind: string, who: Who | "either") {
    const interviewers = { ...talk.interviewers };
    if (who === "either") delete interviewers[kind];
    else interviewers[kind] = who;
    patch({ interviewers });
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
        <Choice label="Conversation mode" value={talk.on ? "on" : "off"} onChange={(v) => patch({ on: v === "on" })} options={ON_OFF} />
      </div>

      {talk.on && (
        <>
          <SubHead>
            <span className="inline-flex items-center gap-1">
              Voice services
              <InfoTip label="About voice services">
                Each interview gets a voice from the first service that works, picked at random among the voices ticked for it. If that service stops, the next one takes over, a woman&apos;s voice with a woman&apos;s and a
                man&apos;s with a man&apos;s. If none works, candidates hear their browser&apos;s own voice.
              </InfoTip>
            </span>
          </SubHead>
          <ol className="space-y-3">
            {talk.services.map((s, n) => (
              <ServiceCard
                key={s.id}
                service={s}
                place={n + 1}
                status={keys[s.id]}
                onChange={setService}
                onStatus={(st) => onKeys({ ...keys, [s.id]: st })}
                onUp={n > 0 ? () => move(n, n - 1) : undefined}
                onDown={n < talk.services.length - 1 ? () => move(n, n + 1) : undefined}
              />
            ))}
          </ol>

          {use}

          <SubHead>Interviewer for each kind</SubHead>
          <ul className="divide-y rounded-xl border">
            {kinds.map((kind) => (
              <li key={kind} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="min-w-0 break-words">{kind}</span>
                <Choice label={`Interviewer for ${kind}`} value={talk.interviewers[kind] ?? "either"} onChange={(v) => setWho(kind, v)} options={WHO} />
              </li>
            ))}
          </ul>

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

const ON_OFF = [
  { id: "on", label: "On" },
  { id: "off", label: "Off" },
] as const;
const WHO = [
  { id: "either", label: "Either" },
  { id: "woman", label: "Woman" },
  { id: "man", label: "Man" },
] as const;

/** One voice service: its place in the order, and behind Set up its key, sound and voices. */
function ServiceCard({
  service,
  place,
  status,
  onChange,
  onStatus,
  onUp,
  onDown,
}: {
  service: VoiceServiceSettings;
  place: number;
  status: VoiceKeyStatus;
  onChange: (s: VoiceServiceSettings) => void;
  onStatus: (s: VoiceKeyStatus) => void;
  onUp?: () => void;
  onDown?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { name, about } = voiceProvider(service.id)!;
  const list = INTERVIEWER_VOICES.filter((v) => v.provider === service.id);
  // Kept in the list's own order, so saving doesn't depend on the order of ticking.
  const offer = (id: string, on: boolean) => onChange({ ...service, voices: list.map((v) => v.id).filter((v) => (v === id ? on : service.voices.includes(v))) });
  const panel = `voice-service-${service.id}`;
  return (
    <li className={cn("rounded-xl border p-3", service.on && "border-primary/40")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums", service.on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")} aria-label={`Place ${place}`}>
          {place}
        </span>
        <div className="min-w-0 flex-1 basis-40">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {name}
            {!status.last4 ? <Badge variant="neutral">No key</Badge> : status.failing ? <Badge variant="danger">Not working</Badge> : null}
          </p>
          <p className="text-xs text-muted-foreground">{status.last4 && status.failing ? `What went wrong: ${aiReasonText(status.failing)}` : about}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button variant="ghost" size="icon" className="size-11 sm:size-8" onClick={onUp} disabled={!onUp} aria-label={`Move ${name} up`}>
            <ChevronUp className="size-4" aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" className="size-11 sm:size-8" onClick={onDown} disabled={!onDown} aria-label={`Move ${name} down`}>
            <ChevronDown className="size-4" aria-hidden />
          </Button>
          <Choice label={`Use ${name}`} value={service.on ? "on" : "off"} onChange={(v) => onChange({ ...service, on: v === "on" })} options={ON_OFF} />
          <Button variant="outline" size="sm" className="h-11 sm:h-8" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={panel}>
            {open ? "Close" : "Set up"}
          </Button>
        </div>
      </div>
      {open && (
        <div id={panel}>
          <ServiceKey id={service.id} name={name} status={status} onStatus={onStatus} />
          {/* Above the voices, so each change can be heard with Listen right below. */}
          {service.id === "sarvam" ? (
            <SarvamSettings sound={service.sound} onChange={(sound) => onChange({ ...service, sound })} />
          ) : service.id === "murf" ? (
            <MurfSettings sound={service.sound} onChange={(sound) => onChange({ ...service, sound })} />
          ) : (
            <GnaniSettings sound={service.sound} onChange={(sound) => onChange({ ...service, sound })} />
          )}
          <SubHead>Voices</SubHead>
          <VoiceList list={list} service={service} onOffer={offer} onWorks={() => status.failing && onStatus({ ...status, failing: null })} />
        </div>
      )}
    </li>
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
            "min-h-11 min-w-11 rounded-md px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-8",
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

const selectCls = "h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 sm:h-9";

/** "Voice settings", with the way back to the defaults while something is changed. */
function SoundHead<T extends object>({ sound, usual, onReset }: { sound: T; usual: T; onReset: (s: T) => void }) {
  const changed = JSON.stringify(sound) !== JSON.stringify({ ...sound, ...usual });
  return (
    <div className="flex items-center justify-between gap-3">
      <SubHead>Voice settings</SubHead>
      {changed && (
        <Button variant="ghost" size="sm" className="mt-2 h-11 sm:h-8" onClick={() => onReset(usual)}>
          Reset to default
        </Button>
      )}
    </div>
  );
}

const times = (n: number) => `${n.toFixed(1)}x`;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function MurfSettings({ sound, onChange }: { sound: MurfSound; onChange: (s: MurfSound) => void }) {
  return (
    <>
      <SoundHead sound={sound} usual={PROVIDER_SOUNDS.murf} onReset={onChange} />
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
        <Slider label="Speed" value={sound.rate} range={MURF_RANGES.rate} show={signed(sound.rate)} ends={["Slower", "Faster"]} onChange={(rate) => onChange({ ...sound, rate })} />
        <Slider label="Loudness" value={sound.loudness} range={LOUDNESS_RANGE} show={times(sound.loudness)} ends={["Quieter", "Louder"]} onChange={(loudness) => onChange({ ...sound, loudness })} />
        <Slider label="Pitch" value={sound.pitch} range={MURF_RANGES.pitch} show={signed(sound.pitch)} ends={["Deeper", "Sharper"]} onChange={(pitch) => onChange({ ...sound, pitch })} />
      </div>
    </>
  );
}

function GnaniSettings({ sound, onChange }: { sound: GnaniSound; onChange: (s: GnaniSound) => void }) {
  return (
    <>
      <SoundHead sound={sound} usual={PROVIDER_SOUNDS.gnani} onReset={onChange} />
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
        <Field label="Speed">
          <select className={selectCls} value={sound.speed} onChange={(e) => onChange({ ...sound, speed: e.target.value as GnaniSound["speed"] })}>
            {GNANI_SPEEDS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </Field>
        <Slider label="Loudness" value={sound.loudness} range={LOUDNESS_RANGE} show={times(sound.loudness)} ends={["Quieter", "Louder"]} onChange={(loudness) => onChange({ ...sound, loudness })} />
      </div>
    </>
  );
}

/** Listen plays what's set here, saved or not. */
function SarvamSettings({ sound, onChange }: { sound: VoiceSound; onChange: (s: VoiceSound) => void }) {
  const set = (p: Partial<VoiceSound>) => onChange({ ...sound, ...p });
  const error = soundError(sound);
  return (
    <>
      <SoundHead sound={sound} usual={PROVIDER_SOUNDS.sarvam} onReset={onChange} />
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
        <Slider label="Pace" value={sound.pace} range={SOUND_RANGES.pace} show={`${sound.pace.toFixed(2)}x`} ends={["Slower", "Faster"]} onChange={(pace) => set({ pace })} />
        <Slider label="Loudness" value={sound.loudness} range={SOUND_RANGES.loudness} show={`${sound.loudness.toFixed(1)}x`} ends={["Quieter", "Louder"]} onChange={(loudness) => set({ loudness })} />
        <Slider label="Pitch" value={sound.pitch} range={SOUND_RANGES.pitch} show={sound.pitch.toFixed(2)} ends={["Deeper", "Sharper"]} onChange={(pitch) => set({ pitch })} />
      </div>
      <div className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-3">
        <Field label="Sample rate (Hz)" hint="Higher is clearer and a larger download.">
          <select className={selectCls} value={sound.rate} onChange={(e) => set({ rate: Number(e.target.value) })}>
            {SOUND_RATES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Audio codec" hint={error ? undefined : "MP3 plays in every browser."}>
          <select className={selectCls} value={sound.codec} onChange={(e) => set({ codec: e.target.value as VoiceSound["codec"] })} aria-invalid={!!error}>
            {SOUND_CODECS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Audio bitrate" hint={bitrateApplies(sound) ? undefined : sound.rate > TOP_STREAM_RATE ? "Set by the provider above 24k." : "Not used by this codec."}>
          <select className={selectCls} value={sound.bitrate} disabled={!bitrateApplies(sound)} onChange={(e) => set({ bitrate: e.target.value as VoiceSound["bitrate"] })}>
            {SOUND_BITRATES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

function Slider({ label, value, range, show, ends, onChange }: { label: string; value: number; range: readonly [number, number, number]; show: string; ends: [string, string]; onChange: (n: number) => void }) {
  return (
    <label className="block">
      <span className="flex items-center justify-between text-xs text-muted-foreground">
        {label}
        <span className="rounded-md border px-2 py-0.5 font-medium text-foreground tabular-nums">{show}</span>
      </span>
      <input type="range" min={range[0]} max={range[1]} step={range[2]} value={value} aria-valuetext={show} onChange={(e) => onChange(Math.round(Number(e.target.value) * 100) / 100)} className="h-11 w-full cursor-pointer accent-primary sm:h-8" />
      <span className="flex justify-between text-[11px] text-muted-foreground" aria-hidden>
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </span>
    </label>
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
    onStatus({ ...status, last4: null, failing: null });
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
      <ConfirmDialog open={remove} onOpenChange={setRemove} title={`Remove the ${name} key?`} description="Its voices stop working until you add a key again." confirmLabel="Remove key" onConfirm={() => void drop()} />
    </div>
  );
}

function VoiceList({ list, service, onOffer, onWorks }: { list: InterviewerVoice[]; service: VoiceServiceSettings; onOffer: (id: string, on: boolean) => void; onWorks: () => void }) {
  const [playing, setPlaying] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);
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
    const ok = await sayNaturally({ voice: v.id, sample: "question", sound: service.sound }, () => {});
    if (turn.current !== mine) return;
    if (ok === "ended") onWorks();
    setPlaying(null);
    setFailed(ok === "failed");
  }

  return (
    <>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-2 py-2 font-medium first:pl-3 sm:px-3">Use</th>
              <th className="px-2 py-2 font-medium first:pl-3 sm:px-3">Name</th>
              <th className="py-2 pr-3 pl-2 text-right font-medium">Sample</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((v) => {
              const on = service.voices.includes(v.id);
              return (
                <tr key={v.id}>
                  <td className="pl-3">
                    <label className="flex size-11 cursor-pointer items-center sm:size-9">
                      <input type="checkbox" checked={on} onChange={(e) => onOffer(v.id, e.target.checked)} aria-label={`Use ${v.name}`} className="size-4 cursor-pointer accent-primary" />
                    </label>
                  </td>
                  <td className="px-2 py-1 sm:px-3">
                    {v.name} <span className="text-xs text-muted-foreground">{v.who}</span>
                  </td>
                  <td className="py-1 pr-3 pl-2 text-right">
                    <Button variant="outline" size="sm" className="h-11 min-w-11 sm:h-8" onClick={() => void listen(v)} aria-label={playing === v.id ? `Stop ${v.name}` : `Listen to ${v.name}`}>
                      {playing === v.id ? <Square className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
                      <span className="max-sm:hidden">{playing === v.id ? "Stop" : "Listen"}</span>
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
          The voice didn&apos;t play. Check the API key above and the credits in your {voiceProviderName(service.id)} account.
        </p>
      )}
    </>
  );
}
