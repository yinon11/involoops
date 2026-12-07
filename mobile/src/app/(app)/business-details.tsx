import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Icon } from "@/components/icons";
import { StackHeader } from "@/components/stack-header";
import { TextField } from "@/components/text-field";
import { ListRow, PrimaryButton, RowGroup, Screen } from "@/components/ui";
import { strings } from "@/constants/copy";
import { useBusiness, type EntityType } from "@/hooks/use-business";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, apiJson } from "@/utils/api";
import { color, font, text } from "@/theme";

const TYPES: EntityType[] = [
  "OSEK_MURSHE",
  "OSEK_PATUR",
  "CHEVRA_BAAM",
  "AMUTA",
  "SHUTAFUT",
];

export default function BusinessDetailsScreen() {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const { entity, ready, reload } = useBusiness();
  const [legalName, setLegalName] = useState("");
  const [legalNameEn, setLegalNameEn] = useState("");
  const [osek, setOsek] = useState("");
  const [entityType, setEntityType] = useState<EntityType>("OSEK_MURSHE");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!entity) return;
    setLegalName(entity.legal_name ?? "");
    setLegalNameEn(entity.legal_name_en ?? "");
    setOsek(entity.osek_murshe ?? "");
    setEntityType(entity.entity_type || "OSEK_MURSHE");
    setStreet(entity.address?.street ?? "");
    setCity(entity.address?.city ?? "");
    setPhone(entity.phone ?? "");
    setEmail(entity.email ?? "");
  }, [entity]);

  const locked = Boolean(entity?.osek_murshe?.trim());

  function typeLabel(type: EntityType): string {
    if (type === "OSEK_PATUR") return t.exemptDealer;
    if (type === "CHEVRA_BAAM") return t.company;
    if (type === "AMUTA") return t.nonprofit;
    if (type === "SHUTAFUT") return t.partnership;
    return t.licensedDealer;
  }

  async function save() {
    if (!legalName.trim()) {
      setError(t.legalName);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await apiJson("/api/v1/business-entity", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          legal_name: legalName.trim(),
          legal_name_en: legalNameEn.trim(),
          osek_murshe: osek.trim(),
          entity_type: entityType,
          address: {
            street: street.trim(),
            city: city.trim(),
            zip: entity?.address?.zip,
            country: entity?.address?.country,
          },
          phone: phone.trim(),
          email: email.trim(),
          tax_year_starts_month: entity?.tax_year_starts_month ?? 1,
          default_vat_inclusive: entity?.default_vat_inclusive ?? true,
        }),
      });
      await reload();
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <StackHeader title={t.businessDetails} backLabel={t.close} />
      <Screen withTabBar={false} gap={14} style={{ paddingTop: 0 }}>
        {!ready ? null : (
          <>
            <TextField label={t.legalName} value={legalName} onChangeText={setLegalName} />
            <TextField label={t.legalNameEn} value={legalNameEn} onChangeText={setLegalNameEn} />
            <TextField
              label={t.businessTaxId}
              value={osek}
              onChangeText={setOsek}
              editable={!locked}
              keyboardType="number-pad"
            />
            <Text style={{ fontFamily: font.bodySemi, fontSize: 12, color: color.muted }}>
              {t.entityType}
            </Text>
            <RowGroup>
              {TYPES.map((type) => (
                <ListRow
                  key={type}
                  height={48}
                  title={typeLabel(type)}
                  trailing={
                    entityType === type ? (
                      <Icon name="check" size={18} color={color.deep} />
                    ) : undefined
                  }
                  onPress={locked ? undefined : () => setEntityType(type)}
                />
              ))}
            </RowGroup>
            <TextField label={t.street} value={street} onChangeText={setStreet} />
            <TextField label={t.city} value={city} onChangeText={setCity} />
            <TextField label={t.phone} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            <TextField
              label={t.email}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            {error ? (
              <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
                {error}
              </Text>
            ) : null}
            {saved ? <Text style={[text.caption, { lineHeight: 20 }]}>{t.save}</Text> : null}
            <PrimaryButton label={t.save} onPress={() => void save()} disabled={busy} />
          </>
        )}
      </Screen>
    </View>
  );
}
