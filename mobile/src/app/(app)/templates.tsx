import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { StackHeader } from "@/components/stack-header";
import { TextField } from "@/components/text-field";
import { ListRow, Pill, PrimaryButton, RowGroup, Screen } from "@/components/ui";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { color, font, radius, text } from "@/theme";

interface TemplateRow {
  id: string;
  name: string;
  accent_color: string | null;
  logo_url: string | null;
  is_default: boolean;
}

function isHttp(value: string | null): value is string {
  return Boolean(value && /^https?:\/\//i.test(value));
}

export default function TemplatesScreen() {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const [rows, setRows] = useState<TemplateRow[] | null>(null);
  const [logo, setLogo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await apiJson<{ data: TemplateRow[] }>("/api/v1/invoice-templates?limit=20");
      setRows(page.data);
      const current = page.data.find((row) => row.is_default) ?? page.data[0];
      setLogo(isHttp(current?.logo_url ?? null) ? current!.logo_url! : "");
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
      setRows((current) => current ?? []);
    }
  }, [t.error]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const selected = rows?.find((row) => row.is_default) ?? rows?.[0] ?? null;

  async function makeDefault(row: TemplateRow) {
    if (row.is_default) return;
    setBusy(true);
    setError(null);
    try {
      await apiJson(`/api/v1/invoice-templates/${row.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ is_default: true }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setBusy(false);
    }
  }

  async function saveLogo() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await apiJson(`/api/v1/invoice-templates/${selected.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ logo_url: logo.trim() ? logo.trim() : null }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <StackHeader title={t.invoiceTemplates} backLabel={t.close} />
      <Screen withTabBar={false} gap={16} style={{ paddingTop: 0 }}>
        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}
        {rows === null ? <ActivityIndicator color={color.deep} /> : null}
        {rows?.length === 0 ? (
          <Text style={[text.caption, { lineHeight: 20 }]}>{t.templatesEmpty}</Text>
        ) : null}
        {rows && rows.length > 0 ? (
          <RowGroup>
            {rows.map((row) => (
              <ListRow
                key={row.id}
                height={56}
                title={row.name}
                leading={
                  <View
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: radius.pill,
                      backgroundColor: row.accent_color || color.accent,
                    }}
                  />
                }
                trailing={
                  row.is_default ? <Pill label={t.defaultTemplate} tone="success" height={22} /> : undefined
                }
                onPress={() => void makeDefault(row)}
              />
            ))}
          </RowGroup>
        ) : null}
        {selected ? (
          <>
            {isHttp(selected.logo_url) ? (
              <Image
                source={{ uri: selected.logo_url }}
                style={{ width: 72, height: 72, borderRadius: radius.tileTight }}
                contentFit="contain"
              />
            ) : (
              <Text style={[text.caption, { lineHeight: 20 }]}>
                {selected.logo_url ? t.logoSet : t.noLogo}
              </Text>
            )}
            <TextField
              label={t.logoUrl}
              value={logo}
              onChangeText={setLogo}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <PrimaryButton label={t.save} onPress={() => void saveLogo()} disabled={busy} />
          </>
        ) : null}
      </Screen>
    </View>
  );
}
