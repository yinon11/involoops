import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ApiProblem, apiJson } from "@/utils/api";

export type EntityType = "OSEK_MURSHE" | "OSEK_PATUR" | "CHEVRA_BAAM" | "AMUTA" | string;

/**
 * The entity's Tax Authority (SHAAM) connection, from
 * `GET /api/v1/business-entity`. Read-only: authorizing and re-authorizing
 * both run through gov.il in a browser, so a client can report the state but
 * not change it.
 */
export interface TaxAuthorityConnection {
  /** True for `connected` and `expiring_soon` — the states that can issue. */
  connected: boolean;
  state:
    | "not_connected"
    | "pending"
    | "connected"
    | "expiring_soon"
    | "expired"
    | "revoked"
    | "error";
  environment: "UAT" | "PROD";
  authorized_at: string | null;
  expires_at: string | null;
  days_until_expiry: number | null;
  last_error_code: string | null;
}

export interface BusinessEntity {
  id: string;
  legal_name: string;
  legal_name_en: string | null;
  osek_murshe: string | null;
  entity_type: EntityType;
  email: string | null;
  phone: string | null;
  address: {
    street?: string;
    city?: string;
    zip?: string;
    country?: string;
  } | null;
  tax_year_starts_month: number;
  default_vat_inclusive: boolean;
  /** Absent when talking to a server from before the field shipped. */
  tax_authority?: TaxAuthorityConnection;
}

/**
 * The issuing entity. A user who has not finished business-details setup
 * gets a 404, which is not an error here — the header just falls back to
 * their own name.
 */
export function useBusiness() {
  const [entity, setEntity] = useState<BusinessEntity | null>(null);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    try {
      setEntity(await apiJson<BusinessEntity>("/api/v1/business-entity"));
    } catch (err) {
      if (!(err instanceof ApiProblem) || err.status !== 404) {
        console.warn("[business-entity] could not load", err);
      }
      setEntity(null);
    } finally {
      setReady(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return { entity, ready, reload: load };
}
