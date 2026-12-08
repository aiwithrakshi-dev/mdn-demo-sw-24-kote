/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { KeyRound } from "lucide-react";
import "./PasswordStepUp.css";

export interface PasswordStepUpProps {
  open: boolean;
  actionLabel: string;
  pending?: boolean;
  error?: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
  onSubmit: (password: string) => void;
}

export default function PasswordStepUp({
  open,
  actionLabel,
  pending = false,
  error,
  returnFocusRef,
  onOpenChange,
  onSubmit,
}: PasswordStepUpProps) {
  const [password, setPassword] = useState("");
  const [validationError, setValidationError] = useState("");
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setPassword("");
      setValidationError("");
    }
  }, [open]);

  const close = () => {
    if (pending) return;
    setPassword("");
    setValidationError("");
    onOpenChange(false);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    if (!password) {
      setValidationError("Enter your current password.");
      passwordRef.current?.focus();
      return;
    }
    setValidationError("");
    onSubmit(password);
  };

  const describedBy = [
    "kote-step-up-help",
    validationError ? "kote-step-up-error" : "",
    error ? "kote-step-up-request-error" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Dialog
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) close();
        else onOpenChange(true);
      }}
    >
      <DialogContent
        className="kote-step-up-dialog"
        onOpenAutoFocus={event => {
          event.preventDefault();
          window.requestAnimationFrame(() => passwordRef.current?.focus());
        }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          window.requestAnimationFrame(() => returnFocusRef?.current?.focus());
        }}
      >
        <DialogHeader>
          <DialogTitle>Confirm your password</DialogTitle>
          <DialogDescription>
            Your password is required before Kote can {actionLabel}. It is used
            only for this request and is not saved or logged.
          </DialogDescription>
        </DialogHeader>
        <form className="kote-step-up-form" onSubmit={submit} noValidate>
          <div className="workspace-field">
            <label htmlFor="kote-step-up-password">
              Current password <span aria-hidden="true">*</span>
            </label>
            <input
              ref={passwordRef}
              id="kote-step-up-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={event => {
                setPassword(event.target.value);
                setValidationError("");
              }}
              aria-invalid={Boolean(validationError || error)}
              aria-describedby={describedBy || undefined}
            />
            <span className="field-help" id="kote-step-up-help">
              This confirmation lasts for the server&apos;s short step-up
              window.
            </span>
            {validationError && (
              <span
                className="field-error"
                id="kote-step-up-error"
                role="alert"
              >
                {validationError}
              </span>
            )}
            {error && (
              <span
                className="field-error"
                id="kote-step-up-request-error"
                role="alert"
              >
                {error}
              </span>
            )}
          </div>
          <DialogFooter>
            <button className="btn btn-outline" type="button" onClick={close}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={pending}
            >
              <KeyRound size={16} aria-hidden="true" />
              {pending ? "Confirming…" : "Confirm and continue"}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
