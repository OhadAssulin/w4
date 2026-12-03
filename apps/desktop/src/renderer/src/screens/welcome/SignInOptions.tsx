import type { AuthProviders } from "@w4/events";
import { ArrowRight, Mail, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { api } from "@/core/api";
import { bridge } from "@/core/config";
import type { Medium } from "./Welcome";

const LABEL = { google: "Continue with Google", apple: "Continue with Apple" } as const;

export function SignInOptions({ onPick }: { onPick: (m: Medium, emailDirect: boolean) => void }) {
  const [providers, setProviders] = useState<AuthProviders | null>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    api
      .providers()
      .then(setProviders)
      .catch(() => {
        setOffline(true);
        setProviders({ oidc: [], email: true, phone: true });
      });
  }, []);
  const oidc = providers?.oidc ?? [];
  const primaryIsEmail = oidc.length === 0;
  return (
    <div className="mt-8 flex flex-col items-start gap-3">
      {oidc.map((p, i) => (
        <Button
          key={p}
          variant={i === 0 ? "cta" : "secondary"}
          size="lg"
          className="min-w-[208px] justify-between"
          trailing={<ArrowRight size={17} />}
          onClick={() => void bridge.openExternal(api.oidcStartUrl(p))}
        >
          {LABEL[p]}
        </Button>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        {(providers?.email ?? true) && (
          <Button
            variant={primaryIsEmail ? "cta" : "secondary"}
            size="lg"
            icon={primaryIsEmail ? undefined : <Mail size={16} />}
            trailing={primaryIsEmail ? <ArrowRight size={17} /> : undefined}
            className={primaryIsEmail ? "min-w-[208px] justify-between" : ""}
            onClick={() => onPick("email", providers?.emailDirect ?? false)}
          >
            Continue with email
          </Button>
        )}
        {(providers?.phone ?? true) && (
          <button
            type="button"
            onClick={() => onPick("phone", false)}
            className="inline-flex items-center gap-1.5 px-1 text-[15px] text-accent-soft hover:text-accent"
          >
            <Smartphone size={15} /> Continue with phone
          </button>
        )}
      </div>
      {offline && <p className="text-[12px] text-faint">Can't reach W4 right now — you can still try signing in.</p>}
    </div>
  );
}
