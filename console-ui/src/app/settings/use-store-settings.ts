"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import {
  EMPTY_SETTINGS_FORM,
  settingsFromApi,
  settingsPatch,
  type StoreSettingsApi,
  type StoreSettingsForm,
} from "./settings-config";

export function useStoreSettings() {
  const toast = useToast();
  const [form, setForm] = useState<StoreSettingsForm>(EMPTY_SETTINGS_FORM);
  const [baseline, setBaseline] = useState<StoreSettingsForm>(
    EMPTY_SETTINGS_FORM,
  );
  const [raw, setRaw] = useState<StoreSettingsApi | null>(null);
  const [backupMarket, setBackupMarket] = useState<
    StoreSettingsApi["backupMarket"] | null
  >(null);
  const [invoiceNextSeq, setInvoiceNextSeq] = useState<number | undefined>();
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const s = await consoleApi.getSettings();
      const mapped = settingsFromApi(s);
      setForm(mapped);
      setBaseline(mapped);
      setRaw(s);
      setInvoiceNextSeq(s.invoiceNextSeq);
      if (s.backupMarket) {
        setBackupMarket(s.backupMarket);
      } else if (s.backupMarketId) {
        const markets = await consoleApi.listMarketsAdmin().catch(() => []);
        const m = markets.find((row) => row.id === s.backupMarketId);
        setBackupMarket(
          m ? { id: m.id, handle: m.handle, name: m.name } : null,
        );
      } else {
        setBackupMarket(null);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  function set<K extends keyof StoreSettingsForm>(
    key: K,
    value: StoreSettingsForm[K],
  ) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function dirty(keys: (keyof StoreSettingsForm)[]) {
    return keys.some((k) => form[k] !== baseline[k]);
  }

  async function saveFields(
    keys: (keyof StoreSettingsForm)[],
    pendingKey: string,
    okMessage = "Saved",
  ) {
    setPending(pendingKey);
    try {
      await consoleApi.updateSettings(settingsPatch(form, keys));
      setBaseline((b) => {
        const next = { ...b };
        for (const k of keys) {
          Object.assign(next, { [k]: form[k] });
        }
        return next;
      });
      toast.success(okMessage);
    } catch (e) {
      toast.error((e as Error).message);
      throw e;
    } finally {
      setPending(null);
    }
  }

  async function saveToggle<K extends keyof StoreSettingsForm>(
    key: K,
    value: StoreSettingsForm[K],
  ) {
    const prev = form[key];
    setForm((f) => ({ ...f, [key]: value }));
    setPending(String(key));
    try {
      await consoleApi.updateSettings({ [key]: value });
      setBaseline((b) => ({ ...b, [key]: value }));
    } catch (e) {
      setForm((f) => ({ ...f, [key]: prev }));
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  return {
    form,
    set,
    baseline,
    raw,
    backupMarket,
    invoiceNextSeq,
    loading,
    pending,
    dirty,
    reload,
    saveFields,
    saveToggle,
  };
}
