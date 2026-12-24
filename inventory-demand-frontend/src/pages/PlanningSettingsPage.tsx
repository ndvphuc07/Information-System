import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Eye, Loader2, Lock, Save } from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { useLanguage } from '../i18n/LanguageContext';
import {
  formatDateTimeForLang,
  formatNumberForLang,
  parseLocalizedNumber,
} from '../i18n/translations';
import {
  getPlanningSettings,
  suggestZScore,
  updatePlanningSettings,
} from '../services/apiService';
import type { Account, PlanningSettings, SettingsPatch } from '../types/api';
import { ForbiddenPage } from './ForbiddenPage';

interface PlanningSettingsPageProps {
  user: Account;
  onLogout: () => void;
}

interface FormDraft {
  targetServiceLevel: string;
  zScoreDisplay: string;
  trendSpikeThreshold: string;
  overstockThresholdPct: string;
  forecastErrorThreshold: string;
  forecastBiasThreshold: string;
  sessionIdleTimeoutMin: string;
}

export function PlanningSettingsPage({ user, onLogout }: PlanningSettingsPageProps) {
  const { lang, t } = useLanguage();
  const isOwner = user.role === 'STORE_OWNER';
  const canAccess = user.role === 'STORE_OWNER' || user.role === 'DEMAND_PLANNER';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'success' | 'error' | null>(null);
  const [settings, setSettings] = useState<PlanningSettings | null>(null);
  const [draft, setDraft] = useState<FormDraft>({
    targetServiceLevel: '',
    zScoreDisplay: '—',
    trendSpikeThreshold: '',
    overstockThresholdPct: '',
    forecastErrorThreshold: '',
    forecastBiasThreshold: '',
    sessionIdleTimeoutMin: '',
  });
  const reqSeqRef = useRef(0);
  const langRef = useRef(lang);

  const syncDraftFromSettings = useCallback(
    (data: PlanningSettings) => {
      const lang = langRef.current;
      setDraft({
        targetServiceLevel: formatNumberForLang(data.targetServiceLevel, lang),
        zScoreDisplay: formatNumberForLang(data.zScore, lang, 3),
        trendSpikeThreshold:
          data.trendSpikeThreshold === null ? '' : formatNumberForLang(data.trendSpikeThreshold, lang),
        overstockThresholdPct:
          data.overstockThresholdPct === null ? '' : formatNumberForLang(data.overstockThresholdPct, lang),
        forecastErrorThreshold:
          data.forecastErrorThreshold === null ? '' : formatNumberForLang(data.forecastErrorThreshold, lang),
        forecastBiasThreshold:
          data.forecastBiasThreshold === null ? '' : formatNumberForLang(data.forecastBiasThreshold, lang),
        sessionIdleTimeoutMin: String(data.sessionIdleTimeoutMin),
      });
    },
    []
  );

  const fetchSettings = useCallback(async () => {
    reqSeqRef.current += 1;
    setLoading(true);
    setLoadError(false);
    try {
      const data = await getPlanningSettings();
      setSettings(data);
      syncDraftFromSettings(data);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [syncDraftFromSettings]);

  useEffect(() => {
    if (canAccess) {
      fetchSettings();
    }
  }, [canAccess, fetchSettings]);

  useEffect(() => {
    if (langRef.current === lang) return;
    langRef.current = lang;

    function reformat(value: string, decimals?: number) {
      const number = parseLocalizedNumber(value);
      return Number.isFinite(number) ? formatNumberForLang(number, lang, decimals) : value;
    }

    setDraft((prev) => ({
      ...prev,
      targetServiceLevel: reformat(prev.targetServiceLevel),
      zScoreDisplay: reformat(prev.zScoreDisplay, 3),
      trendSpikeThreshold: reformat(prev.trendSpikeThreshold),
      overstockThresholdPct: reformat(prev.overstockThresholdPct),
      forecastErrorThreshold: reformat(prev.forecastErrorThreshold),
      forecastBiasThreshold: reformat(prev.forecastBiasThreshold),
    }));
  }, [lang]);

  if (!canAccess) {
    return <ForbiddenPage user={user} onLogout={onLogout} />;
  }

  // Live field validations
  const slNum = parseLocalizedNumber(draft.targetServiceLevel);
  const slInvalid = Number.isNaN(slNum) || slNum <= 50 || slNum > 99.99;

  function validateOptionalNonNeg(val: string): { valid: boolean; parsed: number | null } {
    if (val.trim() === '') return { valid: true, parsed: null };
    const n = parseLocalizedNumber(val);
    if (!Number.isFinite(n) || n < 0) return { valid: false, parsed: null };
    return { valid: true, parsed: n };
  }

  const trendCheck = validateOptionalNonNeg(draft.trendSpikeThreshold);
  const overstockCheck = validateOptionalNonNeg(draft.overstockThresholdPct);
  const fcErrCheck = validateOptionalNonNeg(draft.forecastErrorThreshold);
  const fcBiasCheck = validateOptionalNonNeg(draft.forecastBiasThreshold);

  const timeoutNum = Number(draft.sessionIdleTimeoutMin.trim());
  const timeoutInvalid =
    draft.sessionIdleTimeoutMin.trim() === '' ||
    !Number.isInteger(timeoutNum) ||
    timeoutNum < 1 ||
    timeoutNum > 2_147_483_647;

  const hasAnyValidationError =
    slInvalid ||
    !trendCheck.valid ||
    !overstockCheck.valid ||
    !fcErrCheck.valid ||
    !fcBiasCheck.valid ||
    timeoutInvalid;

  async function handleServiceLevelChange(value: string) {
    setSaveStatus(null);
    setDraft((prev) => ({ ...prev, targetServiceLevel: value, zScoreDisplay: '—' }));
    const seq = ++reqSeqRef.current;
    const parsed = parseLocalizedNumber(value);
    if (Number.isNaN(parsed) || parsed <= 50 || parsed > 99.99) return;

    try {
      const res = await suggestZScore(parsed);
      if (seq === reqSeqRef.current) {
        setDraft((prev) => ({
          ...prev,
          zScoreDisplay: formatNumberForLang(res.zScore, langRef.current, 3),
        }));
      }
    } catch {
      if (seq === reqSeqRef.current) {
        setDraft((prev) => ({ ...prev, zScoreDisplay: '—' }));
      }
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isOwner || !settings || saving || hasAnyValidationError) return;

    const patch: SettingsPatch = {};
    if (slNum !== settings.targetServiceLevel) patch.targetServiceLevel = slNum;
    if (trendCheck.parsed !== settings.trendSpikeThreshold)
      patch.trendSpikeThreshold = trendCheck.parsed;
    if (overstockCheck.parsed !== settings.overstockThresholdPct)
      patch.overstockThresholdPct = overstockCheck.parsed;
    if (fcErrCheck.parsed !== settings.forecastErrorThreshold)
      patch.forecastErrorThreshold = fcErrCheck.parsed;
    if (fcBiasCheck.parsed !== settings.forecastBiasThreshold)
      patch.forecastBiasThreshold = fcBiasCheck.parsed;
    if (timeoutNum !== settings.sessionIdleTimeoutMin) patch.sessionIdleTimeoutMin = timeoutNum;

    if (Object.keys(patch).length === 0) return;

    setSaving(true);
    setSaveStatus(null);
    try {
      const updated = await updatePlanningSettings(patch);
      reqSeqRef.current += 1;
      setSettings(updated);
      syncDraftFromSettings(updated);
      setSaveStatus('success');
    } catch {
      setSaveStatus('error');
    } finally {
      setSaving(false);
    }
  }

  const roInput = 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed';
  const okInput =
    'bg-white border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-200';
  const errInput =
    'bg-white border-red-500 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-200';

  function renderOptionalThreshold(
    id: string,
    label: string,
    value: string,
    valid: boolean,
    onChange: (v: string) => void
  ) {
    return (
      <div>
        <label htmlFor={id} className="block text-xs font-semibold text-slate-700 mb-1.5">
          {label}
        </label>
        <input
          id={id}
          type="text"
          value={!isOwner && value === '' ? t.notConfigured : value}
          placeholder={isOwner ? t.notConfigured : undefined}
          readOnly={!isOwner}
          disabled={!isOwner || saving}
          onChange={(e) => {
            setSaveStatus(null);
            onChange(e.target.value);
          }}
          className={`w-full h-10 px-3 rounded-lg border text-sm font-semibold transition ${
            !isOwner ? roInput : !valid ? errInput : okInput
          }`}
        />
        {isOwner && !valid && (
          <p className="mt-1 text-xs text-red-600 font-medium">{t.nonnegativeErr}</p>
        )}
      </div>
    );
  }

  return (
    <AppLayout user={user} onLogout={onLogout}>
      <div className="max-w-5xl w-full">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-slate-900">{t.pageTitle}</h1>
          {settings && (
            <p className="text-xs font-medium text-slate-500 mt-2">
              {t.lastUpdatedLabel}:{' '}
              <span className="text-slate-700 font-semibold">
                {formatDateTimeForLang(settings.updatedAt, lang)}
              </span>{' '}
              {settings.updatedBy !== null ? `(${t.byUserPrefix} #${settings.updatedBy})` : ''} ·{' '}
              {t.scopeBadge}
            </p>
          )}
        </div>

        {loading && (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-3 text-sm text-slate-600">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span>{t.loadingSettings}</span>
          </div>
        )}

        {!loading && loadError && (
          <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-3">
            <p className="text-sm font-medium text-red-700">{t.loadError}</p>
            <button
              type="button"
              onClick={fetchSettings}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
            >
              {t.retryBtn}
            </button>
          </div>
        )}

        {!loading && !loadError && settings && (
          <>
            {!isOwner && (
              <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-sm text-amber-800">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>{t.readonlyNotice}</span>
              </div>
            )}

            {saveStatus === 'success' && (
              <div
                role="status"
                className="mb-5 p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3 text-sm text-emerald-800"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{t.saveSuccess}</span>
              </div>
            )}

            {saveStatus === 'error' && (
              <div
                role="alert"
                className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-sm text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{t.saveError}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-7"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <h2 className="text-base font-bold text-slate-900">{t.secRop}</h2>
                  {!isOwner && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700">
                      <Eye className="w-3.5 h-3.5 text-slate-500" />
                      <span>{t.readonlyBadge}</span>
                    </span>
                  )}
                </div>

                <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label
                      htmlFor="input-service-level"
                      className="block text-sm font-semibold text-slate-700 mb-1.5"
                    >
                      {t.serviceLevelLabel}
                    </label>
                    <input
                      id="input-service-level"
                      type="text"
                      value={draft.targetServiceLevel}
                      readOnly={!isOwner}
                      disabled={!isOwner || saving}
                      onChange={(e) => handleServiceLevelChange(e.target.value)}
                      className={`w-full h-11 px-3.5 rounded-lg border text-sm font-semibold transition ${
                        !isOwner ? roInput : slInvalid ? errInput : okInput
                      }`}
                    />
                    {isOwner && slInvalid && (
                      <p className="mt-1.5 text-xs text-red-600 font-medium">{t.serviceLevelErr}</p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="input-z-score" className="block text-sm font-semibold text-slate-700">
                        {t.zScoreLabel}
                      </label>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600">
                        {t.readonlyBadge}
                      </span>
                    </div>
                    <input
                      id="input-z-score"
                      type="text"
                      value={slInvalid ? '—' : draft.zScoreDisplay}
                      readOnly
                      disabled
                      className={`w-full h-11 px-3.5 rounded-lg border text-sm font-semibold ${roInput}`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-5 border-t border-slate-100">
                <h2 className="text-base font-bold text-slate-900 mb-4">{t.secD8}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {renderOptionalThreshold(
                    'input-trend',
                    t.trendLabel,
                    draft.trendSpikeThreshold,
                    trendCheck.valid,
                    (v) => setDraft((prev) => ({ ...prev, trendSpikeThreshold: v }))
                  )}
                  {renderOptionalThreshold(
                    'input-overstock',
                    t.overstockLabel,
                    draft.overstockThresholdPct,
                    overstockCheck.valid,
                    (v) => setDraft((prev) => ({ ...prev, overstockThresholdPct: v }))
                  )}
                  {renderOptionalThreshold(
                    'input-fc-err',
                    t.fcErrLabel,
                    draft.forecastErrorThreshold,
                    fcErrCheck.valid,
                    (v) => setDraft((prev) => ({ ...prev, forecastErrorThreshold: v }))
                  )}
                  {renderOptionalThreshold(
                    'input-fc-bias',
                    t.fcBiasLabel,
                    draft.forecastBiasThreshold,
                    fcBiasCheck.valid,
                    (v) => setDraft((prev) => ({ ...prev, forecastBiasThreshold: v }))
                  )}
                  <div>
                    <label
                      htmlFor="input-timeout"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      {t.timeoutLabel}
                    </label>
                    <input
                      id="input-timeout"
                      type="text"
                      value={draft.sessionIdleTimeoutMin}
                      readOnly={!isOwner}
                      disabled={!isOwner || saving}
                      onChange={(e) => {
                        setSaveStatus(null);
                        setDraft((prev) => ({ ...prev, sessionIdleTimeoutMin: e.target.value }));
                      }}
                      className={`w-full h-10 px-3 rounded-lg border text-sm font-semibold transition ${
                        !isOwner ? roInput : timeoutInvalid ? errInput : okInput
                      }`}
                    />
                    {isOwner && timeoutInvalid && (
                      <p className="mt-1 text-xs text-red-600 font-medium">{t.timeoutErr}</p>
                    )}
                  </div>
                </div>
              </div>

              {isOwner && (
                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-4">
                  <button
                    type="submit"
                    disabled={saving || hasAnyValidationError}
                    className={`inline-flex items-center justify-center gap-2 px-5 h-11 rounded-lg text-sm font-semibold transition ${
                      hasAnyValidationError
                        ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                        : saving
                          ? 'bg-blue-400 text-white cursor-wait'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{saving ? t.savingBtn : t.saveBtn}</span>
                  </button>
                </div>
              )}
            </form>
          </>
        )}
      </div>
    </AppLayout>
  );
}
