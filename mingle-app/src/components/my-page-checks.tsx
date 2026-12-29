"use client";

import { Check, ScanFace, ShieldCheck, Smartphone, type LucideIcon } from "lucide-react";
import { resolveVerificationBadgesCopy } from "@/i18n/verification-badges-copy";
import { resolveVerifyInviteCopy } from "@/i18n/verify-invite-copy";

// A label too long for half the row (vi, ru) takes a second line; it is never cut.
const CHECK_BUTTON_LABEL_CLASS = "min-w-0 text-center [overflow-wrap:anywhere] [text-wrap:balance]";

function CheckButton({ qa, icon: Icon, done, doneLabel, label, disabled = false, onOpen }: {
  qa: string;
  icon: LucideIcon;
  done: boolean;
  doneLabel: string;
  label: string;
  disabled?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-qa={qa}
      onClick={onOpen}
      disabled={done || disabled}
      className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 font-bold leading-[1.15] transition ${done
        ? "min-h-10 bg-emerald-50 py-1 text-[13px] text-emerald-700"
        : "min-h-12 bg-slate-950 py-2 text-[14px] text-white active:scale-[0.985] disabled:opacity-50"}`}
    >
      <Icon size={17} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
      <span className={CHECK_BUTTON_LABEL_CLASS}>{done ? doneLabel : label}</span>
      {done ? <Check size={14} strokeWidth={3} className="shrink-0" aria-hidden="true" /> : null}
    </button>
  );
}

/**
 * The two checks on My page, both optional since 2026-12-29: a card that says
 * what they are good for while one is open, two green chips once done.
 * `face` / `phone`: null while not known yet (or, for the number, not offered
 * to this person), so an already verified account never sees the card flash by.
 */
export default function MyPageChecks({ locale, face, phone, onOpenFace, onOpenPhone }: {
  locale: string;
  face: boolean | null;
  phone: { verified: boolean; available: boolean } | null;
  onOpenFace: () => void;
  onOpenPhone: () => void;
}) {
  if (face === null) return null;
  const copy = resolveVerifyInviteCopy(locale);
  const badges = resolveVerificationBadgesCopy(locale);
  const open = !face || (phone !== null && !phone.verified);
  const buttons = (
    <div className={`grid items-stretch gap-2 ${phone ? "grid-cols-2" : "grid-cols-1"}`}>
      {phone ? (
        <CheckButton qa="my-page-phone-verify" icon={Smartphone} done={phone.verified} doneLabel={badges.phone} label={copy.phone} disabled={!phone.available} onOpen={onOpenPhone} />
      ) : null}
      <CheckButton qa="my-page-selfie-verify" icon={ScanFace} done={face} doneLabel={badges.face} label={copy.face} onOpen={onOpenFace} />
    </div>
  );
  if (!open) return <div className="mt-2">{buttons}</div>;
  return (
    <div data-qa="my-page-verify-card" className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
      <div className="flex items-start gap-2.5">
        <ShieldCheck size={22} strokeWidth={2.2} className="mt-px shrink-0 text-amber-600" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[15px] font-bold leading-snug text-slate-950">{copy.title}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-slate-600">{copy.body}</p>
        </div>
      </div>
      <div className="mt-3">{buttons}</div>
    </div>
  );
}
