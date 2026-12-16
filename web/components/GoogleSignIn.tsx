"use client";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RotateCcw } from "lucide-react";

type GoogleIdApi = {
  initialize(options: Record<string, unknown>): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdApi } };
  }
}

let scriptLoad: Promise<GoogleIdApi> | null = null;
function loadGoogleIdentity(): Promise<GoogleIdApi> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  scriptLoad ??= new Promise<GoogleIdApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      const api = window.google?.accounts?.id;
      if (api) resolve(api);
      else reject(new Error("โหลดปุ่มเข้าสู่ระบบด้วย Google ไม่สำเร็จ"));
    };
    script.onerror = () => {
      scriptLoad = null;
      script.remove();
      reject(new Error("โหลดปุ่มเข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ต"));
    };
    document.head.appendChild(script);
  });
  return scriptLoad;
}

// Each attempt gets a fresh nonce; the server keeps it in an HttpOnly cookie.
async function startGoogleAttempt(): Promise<{ clientId: string; nonce: string }> {
  const response = await fetch("/api/auth/google", {
    cache: "no-store",
    credentials: "same-origin",
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok)
    throw new Error(
      body?.error?.message || "เริ่มเข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่",
    );
  return body.data;
}

// For display only. The server verifies the token itself and never trusts these values.
export function googleProfilePreview(credential: string) {
  try {
    const part = credential.split(".")[1] || "";
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    const text = new TextDecoder().decode(
      Uint8Array.from(json, (char) => char.charCodeAt(0)),
    );
    const claims = JSON.parse(text);
    return {
      email: typeof claims.email === "string" ? claims.email : "",
      name: typeof claims.name === "string" ? claims.name : "",
    };
  } catch {
    return { email: "", name: "" };
  }
}

export function GoogleSignInButton({
  onCredential,
  attempt = 0,
  disabled = false,
  text = "signin_with",
}: {
  onCredential: (credential: string) => void;
  /** Increase to start a new attempt, for example after a failed sign-in. */
  attempt?: number;
  disabled?: boolean;
  text?: "signin_with" | "signup_with" | "continue_with";
}) {
  const holder = useRef<HTMLDivElement>(null);
  const handler = useRef(onCredential);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    handler.current = onCredential;
  }, [onCredential]);
  useEffect(() => {
    let active = true;
    setState("loading");
    setMessage("");
    Promise.all([loadGoogleIdentity(), startGoogleAttempt()])
      .then(([google, config]) => {
        const target = holder.current;
        if (!active || !target) return;
        google.initialize({
          client_id: config.clientId,
          nonce: config.nonce,
          callback: (response: { credential?: string }) => {
            if (response.credential) handler.current(response.credential);
          },
          ux_mode: "popup",
          context: text === "signup_with" ? "signup" : "signin",
          auto_select: false,
          itp_support: true,
        });
        target.replaceChildren();
        google.renderButton(target, {
          type: "standard",
          theme: "filled_blue",
          size: "large",
          shape: "pill",
          text,
          logo_alignment: "left",
          locale: "th",
          width: Math.max(220, Math.min(360, target.clientWidth || 320)),
        });
        setState("ready");
      })
      .catch((error) => {
        if (!active) return;
        setMessage(
          error instanceof Error && error.name !== "TimeoutError"
            ? error.message
            : "เชื่อมต่อใช้เวลานานเกินไป กรุณาลองใหม่",
        );
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [attempt, retry, text]);
  return (
    <div className="google-signin" aria-busy={state === "loading"}>
      <div
        ref={holder}
        className={`google-signin-button${disabled ? " is-disabled" : ""}`}
        hidden={state === "error"}
      />
      {state === "loading" && (
        <span className="muted google-signin-status">
          <LoaderCircle className="spin" size={16} />
          กำลังเตรียมปุ่ม Google
        </span>
      )}
      {state === "error" && (
        <div className="studio-alert" role="alert">
          {message}
          <button
            type="button"
            className="secondary-button"
            onClick={() => setRetry((value) => value + 1)}
          >
            <RotateCcw size={16} /> ลองใหม่
          </button>
        </div>
      )}
    </div>
  );
}
