import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { CodeInput } from "@/components/auth/CodeInput";
import { Spinner } from "@/components/common/Button";
import { api, errorMessage } from "@/core/api";
import { signIn } from "@/core/session";
import type { Medium } from "./Welcome";

const RESEND_AFTER = 30;

export function CodeStep({ medium, target, onBack }: { medium: Medium; target: string; onBack: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_AFTER);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const verify = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.verifyCode(target, value);
      await signIn(result);
    } catch (err) {
      setError(errorMessage(err) === "That doesn't look right. Check it and try again." ? "That code didn't work. Check it and try again." : errorMessage(err));
      setCode("");
      setBusy(false);
    }
  };

  const resend = async () => {
    setWait(RESEND_AFTER);
    setError(null);
    try {
      if (medium === "email") await api.emailStart(target);
      else await api.phoneStart(target);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="animate-fade-up">
      <button type="button" onClick={onBack} className="mb-6 inline-flex items-center gap-1.5 text-[14px] text-muted hover:text-ink">
        <ArrowLeft size={15} /> {medium === "email" ? "Use a different email" : "Use a different number"}
      </button>
      <h1 className="text-[44px] leading-[50px] font-bold tracking-[-0.045em] text-[#302c3c]">
        Check your {medium === "email" ? "inbox" : "messages"}
      </h1>
      <p className="mt-4 text-[15px] leading-[24px] text-[#8c8796]">
        Enter the 6-digit code we sent to <span className="font-medium text-ink-2">{target}</span>
        {medium === "email" && <> — or just click the magic link in the email.</>}
      </p>
      <div className="mt-8 flex items-center gap-4">
        <CodeInput value={code} onChange={setCode} onComplete={(c) => void verify(c)} disabled={busy} error={Boolean(error)} />
        {busy && <Spinner className="text-accent" size={20} />}
      </div>
      {error && <p className="mt-3 text-[13px] text-danger">{error}</p>}
      <p className="mt-6 text-[14px] text-muted">
        Didn't get it?{" "}
        {wait > 0 ? (
          <span className="text-faint">Resend in {wait}s</span>
        ) : (
          <button type="button" onClick={() => void resend()} className="font-medium text-accent-link hover:underline">
            Send a new code
          </button>
        )}
      </p>
    </div>
  );
}
