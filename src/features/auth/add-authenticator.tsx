"use client";

import { useState, useTransition } from "react";
import { CodeForm } from "@/components/code-form";
import { CopyButton } from "@/components/copy-button";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { confirmAuthenticator, type Enrollment, startAuthenticator } from "./actions";

export function AddAuthenticator({ purpose }: { purpose?: "backup" }) {
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function begin() {
    startTransition(async () => {
      setError(undefined);
      const result = await startAuthenticator();
      if ("error" in result) setError(result.error);
      else setEnrollment(result);
    });
  }

  if (!enrollment) {
    return (
      <div className="space-y-4">
        <FormError>{error}</FormError>
        <Button onClick={begin} disabled={pending} className="w-full">
          {pending ? "QR code তৈরি হচ্ছে…" : "QR code দেখান"}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p>অন্য ফোনের authenticator app দিয়ে scan করুন।</p>
        {/* Dark squares on white, in dark mode too, or cameras cannot read it. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, nothing to optimise */}
        <img
          src={enrollment.qr}
          alt="Authenticator app দিয়ে scan করার QR code"
          width={200}
          height={200}
          className="mx-auto size-50 rounded-sm bg-white p-2"
        />
        <p className="text-muted-foreground">এই ফোনেই authenticator থাকলে scan লাগবে না:</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={enrollment.uri}>Authenticator app খুলুন</a>
          </Button>
          <CopyButton text={enrollment.secret} label="Setup key copy করুন" />
        </div>
      </div>
      <CodeForm
        action={confirmAuthenticator}
        factors={[{ id: enrollment.factorId, name: "Main" }]}
        button="Code মেলান"
        purpose={purpose}
      />
    </div>
  );
}
