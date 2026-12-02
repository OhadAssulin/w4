import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { api, errorMessage } from "@/core/api";
import { signIn } from "@/core/session";
import type { Medium } from "./Welcome";

export function normalizePhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, "");
  return digits.startsWith("+") ? digits : `+${digits}`;
}

interface Props {
  medium: Medium;
  /** Email sign-in without a code (server has EMAIL_SIGNIN=direct). */
  direct: boolean;
  onBack: () => void;
  onSent: (target: string) => void;
}

export function ContactStep({ medium, direct, onBack, onSent }: Props) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const email = medium === "email";
  const valid = email ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) : value.replace(/\D/g, "").length >= 7;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const target = email ? value.trim().toLowerCase() : normalizePhone(value);
    try {
      if (email && direct) {
        await signIn(await api.emailDirect(target));
        return;
      }
      if (email) await api.emailStart(target);
      else await api.phoneStart(target);
      onSent(target);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="animate-fade-up"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <button type="button" onClick={onBack} className="mb-6 inline-flex items-center gap-1.5 text-[14px] text-muted hover:text-ink">
        <ArrowLeft size={15} /> Back
      </button>
      <h1 className="text-[44px] leading-[50px] font-bold tracking-[-0.045em] text-[#302c3c]">
        {email ? "What's your email?" : "What's your number?"}
      </h1>
      <p className="mt-4 text-[15px] leading-[24px] text-[#8c8796]">
        {email && direct
          ? "Enter your email to sign in. New here? This creates your account."
          : email
          ? "We'll email you a 6-digit code and a magic link. New here? This creates your account."
          : "We'll text you a 6-digit code. Include your country code, like +1 or +44."}
      </p>
      <TextField
        className="mt-8"
        autoFocus
        type={email ? "email" : "tel"}
        placeholder={email ? "you@example.com" : "+1 555 123 4567"}
        aria-label={email ? "Email address" : "Phone number"}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        error={error}
      />
      <Button type="submit" variant="cta" size="lg" className="mt-5 min-w-[200px] justify-between" disabled={!valid} loading={busy} trailing={<ArrowRight size={17} />}>
        {email && direct ? "Continue" : "Send code"}
      </Button>
    </form>
  );
}
