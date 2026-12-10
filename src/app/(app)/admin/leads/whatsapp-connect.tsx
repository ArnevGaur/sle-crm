"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { connectWhatsAppAction } from "@/server/actions/leads";
import { Alert, Button } from "@/components/ui";

type FBLoginResponse = { authResponse?: { code?: string } | null };
type FBSdk = {
  init: (opts: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }) => void;
  login: (cb: (r: FBLoginResponse) => void, opts: Record<string, unknown>) => void;
};
declare global {
  interface Window {
    FB?: FBSdk;
    fbAsyncInit?: () => void;
  }
}

/**
 * Meta Embedded Signup, "WhatsApp Business app" (coexistence) flavour: SLE keeps using the
 * WhatsApp Business app on their phone, and the CRM receives a copy of every message.
 */
export function WhatsAppConnect({ appId, configId, version }: { appId: string; configId: string; version: string }) {
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState<{ ok?: string; error?: string }>({});
  const [pending, startTransition] = useTransition();
  const session = useRef<{ wabaId?: string; phoneNumberId?: string; code?: string }>({});

  useEffect(() => {
    if (window.FB) {
      // SDK already loaded by an earlier visit to this page (client-side navigation).
      void Promise.resolve().then(() => setReady(true));
      return;
    }
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      setReady(true);
    };
    const script = document.createElement("script");
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.crossOrigin = "anonymous";
    document.body.appendChild(script);
  }, [appId, version]);

  useEffect(() => {
    // The popup reports the chosen account and number with postMessage; the login callback
    // brings the code. They can arrive in either order, so finish when both are in.
    function onMessage(event: MessageEvent) {
      if (!/(^|\.)facebook\.com$/.test(new URL(event.origin).hostname)) return;
      let data: { type?: string; event?: string; data?: { waba_id?: string; phone_number_id?: string; error_message?: string } };
      try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (data.event?.startsWith("FINISH")) {
        session.current.wabaId = data.data?.waba_id;
        session.current.phoneNumberId = data.data?.phone_number_id;
        finish();
      } else if (data.event === "CANCEL") {
        setResult({ error: "Signup was closed before it finished." });
      } else if (data.event === "ERROR") {
        setResult({ error: data.data?.error_message ?? "Meta reported an error during signup." });
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });

  function finish() {
    const { code, wabaId, phoneNumberId } = session.current;
    if (!code || !wabaId || !phoneNumberId) return;
    session.current = {};
    startTransition(async () => setResult(await connectWhatsAppAction({ code, wabaId, phoneNumberId })));
  }

  function start() {
    setResult({});
    session.current = {};
    window.FB?.login(
      (response) => {
        const code = response.authResponse?.code;
        if (!code) return setResult({ error: "Signup was cancelled." });
        session.current.code = code;
        finish();
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      },
    );
  }

  return (
    <div className="space-y-2">
      <Button type="button" onClick={start} disabled={!ready || pending}>
        {pending ? "Connecting…" : ready ? "Connect WhatsApp Business app" : "Loading…"}
      </Button>
      {result.ok && <Alert tone="success">{result.ok}</Alert>}
      {result.error && <Alert>{result.error}</Alert>}
    </div>
  );
}
