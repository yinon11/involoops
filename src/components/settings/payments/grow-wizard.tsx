"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Copy, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useI18n } from "@/lib/i18n/client";
import { CredentialsForm } from "./credentials-form";
import { ConnectionPanel } from "./connection-panel";
import type { ConnectionView } from "@/lib/payments/connection";
import type { CredentialFieldDescriptor } from "@/lib/payments/registry";
import type { PaymentEnvironment } from "@/db/schema/payment-provider-connections";

/**
 * The Grow setup flow.
 *
 * Step order is fixed by what Grow actually requires, not by what makes a
 * tidy wizard: credentials are issued by hand and callbacks are switched on
 * per account, so the prerequisites step exists to stop a business pasting
 * credentials and then waiting weeks for a callback that was never enabled.
 *
 * The prerequisites gate is local state on purpose. Those three checkboxes
 * assert things only Grow can confirm, so storing them would be recording a
 * claim as a fact; the callback heartbeat in `ConnectionPanel` is what
 * actually verifies the one that matters.
 */
export function GrowWizard({
  environment,
  fields,
  connection,
  supportEmail,
  step,
}: {
  environment: PaymentEnvironment;
  fields: CredentialFieldDescriptor[];
  connection: ConnectionView | null;
  supportEmail: string | null;
  step: "ENTER_CREDENTIALS" | "REGISTER_WEBHOOK_AND_VERIFY" | "CONNECTED";
}) {
  const { dict } = useI18n();
  const W = dict.payments.wizard;

  const [prereqAcked, setPrereqAcked] = useState(step !== "ENTER_CREDENTIALS");
  const [checks, setChecks] = useState([false, false, false]);
  const [editingCredentials, setEditingCredentials] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);

  // ── Step 1: prerequisites ──────────────────────────────────────────
  if (!prereqAcked) {
    const items = [W.prereq.item1, W.prereq.item2, W.prereq.item3];
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{W.prereq.title}</CardTitle>
          <p className="text-sm text-slate-600">{W.prereq.description}</p>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-3">
            {items.map((text, idx) => (
              <label
                key={idx}
                className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-800"
              >
                <Checkbox
                  className="mt-0.5"
                  checked={checks[idx]}
                  onCheckedChange={(on) =>
                    setChecks((c) =>
                      c.map((v, i) => (i === idx ? on === true : v)),
                    )
                  }
                />
                <span>{text}</span>
              </label>
            ))}
          </div>

          {/*
            The "ask support to enable webhooks" step is where businesses
            stall, so the email is written for them rather than described.
          */}
          {supportEmail && (
            <div className="space-y-2 rounded-md border bg-slate-50 px-3 py-3">
              <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                <Mail className="h-4 w-4" />
                {W.prereq.emailTitle}
              </p>
              <p className="text-sm text-slate-700">{W.prereq.emailBody}</p>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={`mailto:${supportEmail}?body=${encodeURIComponent(W.prereq.emailBody)}`}
                  className="text-sm font-medium text-indigo-700 hover:underline"
                  dir="ltr"
                >
                  {supportEmail}
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(W.prereq.emailBody);
                      setEmailCopied(true);
                      window.setTimeout(() => setEmailCopied(false), 2000);
                    } catch {
                      /* the text is on screen; nothing to recover */
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
                >
                  {emailCopied ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-green-700" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {emailCopied
                    ? dict.payments.card.copied
                    : dict.payments.card.copy}
                </button>
              </div>
            </div>
          )}

          <Button
            onClick={() => setPrereqAcked(true)}
            disabled={!checks.every(Boolean)}
            className="gap-2"
          >
            {W.prereq.confirm}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </Button>
        </CardContent>
      </Card>
    );
  }

  // ── Step 2: credentials (also the "edit" path from a live connection) ──
  if (step === "ENTER_CREDENTIALS" || editingCredentials) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{W.credentials.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <CredentialsForm
            provider="grow"
            environment={environment}
            fields={fields}
            hint={connection?.hint ?? {}}
            onCancel={
              editingCredentials
                ? () => setEditingCredentials(false)
                : undefined
            }
          />
        </CardContent>
      </Card>
    );
  }

  if (!connection) {
    // Defensive: the server derives `step` from the connection, so this is
    // unreachable. Rendering the form beats rendering nothing.
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{W.credentials.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <CredentialsForm
            provider="grow"
            environment={environment}
            fields={fields}
            hint={{}}
          />
        </CardContent>
      </Card>
    );
  }

  // ── Steps 3 + 4: callback URL, verification, methods ───────────────
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {step === "CONNECTED" ? W.connected.title : W.webhook.title}
          </CardTitle>
          <p className="text-sm text-slate-600">
            {step === "CONNECTED" ? W.connected.body : W.webhook.description}
          </p>
        </CardHeader>
        <CardContent>
          <ConnectionPanel
            connection={connection}
            onEditCredentials={() => setEditingCredentials(true)}
          />
        </CardContent>
      </Card>

      {/*
        What this connection is actually for. Saying it here keeps the
        connect page honest about the fact that connecting is a means, not
        the feature — and phase 2 replaces this card with the real CTA.
      */}
      {step === "CONNECTED" && (
        <Card className="border-indigo-200 bg-indigo-50/50">
          <CardHeader>
            <CardTitle className="text-base">{W.connected.nextTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-700">
            <p>{W.connected.nextBody}</p>
            <Link
              href="/outbound/payment-links/new"
              className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline"
            >
              {W.connected.nextCta}
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
