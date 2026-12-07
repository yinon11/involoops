import { useState } from "react";
import { Text, View } from "react-native";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson, idempotencyKey } from "@/utils/api";
import { TextField } from "@/components/text-field";
import { SectionCard } from "@/components/section-card";
import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { color, font, radius } from "@/theme";

/**
 * "Send by email" card for an issued document. Handles the SHAAM gate:
 * a 409 from the send reveals the queue-for-clear / force options, same
 * as the browser's send dialog.
 */
export function SendEmailCard({
  invoiceId,
  number,
  defaultRecipient,
}: {
  invoiceId: string;
  number: string;
  defaultRecipient: string;
}) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const [recipient, setRecipient] = useState(defaultRecipient);
  const [sendPending, setSendPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [queued, setQueued] = useState(false);
  const [shaamGated, setShaamGated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendEmail(mode: "normal" | "force" | "queue" = "normal") {
    if (sendPending) return;
    setSendPending(true);
    setError(null);
    try {
      const subject = number ? `${t.emailSubjectPrefix} ${number}` : t.emailSubjectPrefix;
      await apiJson(`/api/v1/outbound-invoices/${invoiceId}/send`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey() },
        body: JSON.stringify({
          to: recipient.trim(),
          subject,
          body: t.emailBody,
          ...(mode === "force" ? { force: true } : {}),
          ...(mode === "queue" ? { queue_for_clear: true } : {}),
        }),
      });
      if (mode === "queue") {
        setQueued(true);
      } else {
        setSent(true);
      }
      setShaamGated(false);
    } catch (err) {
      // 409 means the SHAAM gate blocked the send — same as the browser's
      // send modal, offer queue-for-clear or an explicit force send.
      if (mode === "normal" && err instanceof ApiProblem && err.status === 409) {
        setShaamGated(true);
      } else {
        setError(err instanceof ApiProblem ? err.message : t.error);
      }
    } finally {
      setSendPending(false);
    }
  }

  return (
    <SectionCard title={t.sendByEmail}>
      <TextField
        label={t.recipientEmail}
        value={recipient}
        onChangeText={setRecipient}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      {error ? (
        <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
          {error}
        </Text>
      ) : null}
      {sent ? (
        <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.success }}>{t.emailSent}</Text>
      ) : queued ? (
        <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.success }}>{t.queuedOk}</Text>
      ) : shaamGated ? (
        <View
          style={{
            backgroundColor: color.warnBg,
            borderRadius: radius.tile,
            borderCurve: "continuous",
            padding: 14,
            gap: 10,
          }}
        >
          <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.warnChip }}>
            {t.shaamGateTitle}
          </Text>
          <Text style={{ fontFamily: font.body, fontSize: 13, color: color.warnChip, lineHeight: 19 }}>
            {t.shaamGateBody}
          </Text>
          <PrimaryButton
            height={48}
            label={sendPending ? t.loading : t.queueSend}
            disabled={sendPending}
            onPress={() => void sendEmail("queue")}
          />
          <SecondaryButton
            height={48}
            label={sendPending ? t.loading : t.sendAnyway}
            disabled={sendPending}
            onPress={() => void sendEmail("force")}
          />
        </View>
      ) : (
        <SecondaryButton
          height={48}
          label={sendPending ? t.loading : t.sendByEmail}
          disabled={sendPending || !recipient.trim()}
          onPress={() => void sendEmail()}
        />
      )}
    </SectionCard>
  );
}
