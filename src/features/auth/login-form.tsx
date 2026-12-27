"use client";

import { useActionState, useId } from "react";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn } from "./actions";

export function LoginForm() {
  const id = useId();
  const [state, action, pending] = useActionState(signIn, {});
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={id}>Email</Label>
        <Input id={id} name="email" type="email" autoComplete="username" autoCapitalize="none" required />
      </div>
      <PasswordField label="Password" name="password" autoComplete="current-password" required />
      <FormError>{state.error}</FormError>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Login হচ্ছে…" : "Login করুন"}
      </Button>
    </form>
  );
}
