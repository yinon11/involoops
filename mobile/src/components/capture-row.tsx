import { Text, View } from "react-native";
import { Icon } from "@/components/icons";
import { AmountStatus, ListRow, PageSkeletonTile, Shimmer, SkeletonBar } from "@/components/ui";
import { strings, type Copy, type Locale } from "@/constants/copy";
import { CATEGORY_ICONS, categoryLabel } from "@/utils/categories";
import type { Capture, Source } from "@/hooks/use-books";
import { formatMoneyPrecise, relativeDay } from "@/utils/format";
import { color, font, radius } from "@/theme";

/**
 * How the document arrived, for the list subtitle.
 *
 * `null` only for `unknown` — rows from before the server recorded this,
 * which is common on older accounts. Showing "scanned" there would be the
 * guess this field exists to replace.
 */
export function sourceLabel(source: Source, t: Copy): string | null {
  switch (source) {
    case "mobile":
      return t.sourceScanned;
    case "email":
      return t.sourceEmail;
    case "web":
      return t.sourceUploaded;
    case "api":
      return t.sourceApi;
    case "issued":
      return t.sourceIssued;
    default:
      return null;
  }
}

/** Saved / Check VAT / Pick category — the one-word verdict on a row. */
export function captureStatus(row: Capture, t: Copy): { label: string; color: string } {
  if (row.complete) return { label: t.statusSaved, color: color.success };
  if (row.status === "rejected") return { label: t.statusRejected, color: color.muted };
  if (row.vat === null) return { label: t.statusCheckVat, color: color.warn };
  if (row.category === null) return { label: t.statusPickCategory, color: color.warn };
  return { label: t.statusNeedsReview, color: color.warn };
}

/** The bordered page thumbnail with the category icon inside. */
function Thumbnail({ row }: { row: Capture }) {
  if (row.processing) return <PageSkeletonTile />;
  return (
    <View
      style={{
        width: 36,
        height: 44,
        borderRadius: 6,
        backgroundColor: color.bg,
        borderWidth: 1,
        borderColor: color.border,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={row.category ? CATEGORY_ICONS[row.category] : "invoice"} size={18} color={color.deep} />
    </View>
  );
}

/**
 * One line of "Recent captures" on Home. An invoice still being read shows
 * the shimmer row instead of numbers it does not have yet.
 */
export function CaptureRow({
  row,
  locale,
  onPress,
}: {
  row: Capture;
  locale: Locale;
  onPress: () => void;
}) {
  const t = strings(locale);

  if (row.processing) {
    return (
      <ListRow
        height={60}
        leading={<PageSkeletonTile />}
        title={t.readingInvoice}
        subtitle={t.extractingNow}
        trailing={
          <Shimmer>
            <SkeletonBar width={56} height={12} />
          </Shimmer>
        }
        onPress={onPress}
        accessibilityLabel={t.readingInvoice}
      />
    );
  }

  const status = captureStatus(row, t);
  const date = relativeDay(row.date, locale, { today: t.today, yesterday: t.yesterday });
  // No category is now a real state rather than a failed guess, and the
  // trailing status already says "Pick category" — so say nothing here
  // instead of filing it under "Other".
  const subtitle = [date, row.category ? categoryLabel(row.category, t) : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <ListRow
      height={60}
      leading={<Thumbnail row={row} />}
      title={row.vendor ?? t.vendor}
      subtitle={subtitle}
      trailing={
        <AmountStatus
          amount={formatMoneyPrecise(row.amount, row.currency, locale)}
          status={status.label}
          statusColor={status.color}
        />
      }
      onPress={onPress}
      accessibilityLabel={`${row.vendor ?? t.vendor}, ${formatMoneyPrecise(row.amount, row.currency, locale)}, ${status.label}`}
    />
  );
}

/** The same row in the Invoices list: a soft icon tile instead of a page. */
export function InvoiceListRow({
  row,
  locale,
  onPress,
}: {
  row: Capture;
  locale: Locale;
  onPress: () => void;
}) {
  const t = strings(locale);
  const status = captureStatus(row, t);
  const subtitle = [
    row.category ? categoryLabel(row.category, t) : null,
    sourceLabel(row.source, t),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <ListRow
      leading={
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: radius.tileTight,
            borderCurve: "continuous",
            backgroundColor: color.accentSoft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name={row.category ? CATEGORY_ICONS[row.category] : "invoice"}
            size={18}
            color={color.deep}
          />
        </View>
      }
      title={
        row.processing ? (
          <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.ink }}>
            {t.readingInvoice}
          </Text>
        ) : (
          (row.vendor ?? t.vendor)
        )
      }
      subtitle={row.processing ? t.extractingNow : subtitle}
      trailing={
        row.processing ? (
          <Shimmer>
            <SkeletonBar width={56} height={12} />
          </Shimmer>
        ) : (
          <AmountStatus
            amount={formatMoneyPrecise(row.amount, row.currency, locale)}
            status={status.label}
            statusColor={status.color}
          />
        )
      }
      onPress={onPress}
    />
  );
}
