import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { useLanguage } from '../i18n/LanguageContext';
import { CATALOG_TRANSLATIONS, FORECAST_TRANSLATIONS } from '../i18n/translations';
import { ApiError, type Account } from '../types/api';
import {
  compareScenarios, demandProducts, evaluateByCategory, evaluateForecast, getSignalStatus, importSignalsCsv, listScenarios, methods, previewForecast, readScenario, renameScenario, saveScenario, syncMarketSignals,
  type CategoryEvaluation, type DemandSKU, type Evaluation, type ForecastInput, type ForecastResult, type Method, type Page,
  type Point, type Scenario, type ScenarioComparison, type ScenarioDetail, type SignalStatus,
} from '../services/forecastService';

type Props = { user: Account; onLogout: () => void };
const card = 'rounded-2xl border border-slate-200 bg-white p-4 md:p-5';
const control = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const primary = 'rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50';
const cell = 'px-3 py-2 text-left align-top';

function useLabels() {
  const { lang } = useLanguage();
  return {
    nav: FORECAST_TRANSLATIONS[lang], common: CATALOG_TRANSLATIONS[lang], lang,
    number: new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }),
    integer: new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }),
    percent: new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 2 }),
    date: new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeZone: 'UTC' }),
  };
}

type Labels = ReturnType<typeof useLabels>;
function errorText(error: unknown, { nav, common }: Labels, fallback = common.error) {
  if (!(error instanceof ApiError)) return fallback;
  switch (error.code) {
    case 'NO_HISTORY': return nav.noHistory;
    case 'INSUFFICIENT_HISTORY': return nav.notEnough;
    case 'EVENT_OUTSIDE_HORIZON': return nav.invalidEvent;
    case 'SCENARIO_NAME_USED': return nav.duplicate;
    default: return fallback;
  }
}

function Screen({ user, onLogout, title, children }: Props & { title: string; children: ReactNode }) {
  return <AppLayout user={user} onLogout={onLogout}><div className="space-y-5">
    <h1 className="text-2xl font-bold">{title}</h1>{children}
  </div></AppLayout>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium">{label}{children}</label>;
}

function ErrorMessage({ message }: { message: string }) {
  return <p role="alert" className="text-sm text-red-700">{message}</p>;
}

function Pager({ page, count, size, setPage }: { page: number; count: number; size: number; setPage: (page: number) => void }) {
  const { common, number } = useLabels();
  const last = Math.max(1, Math.ceil(count / size));
  return last > 1 ? <div className="flex items-center gap-3 text-sm">
    <button type="button" className={secondary} disabled={page === 1} onClick={() => setPage(page-1)}>{common.prev}</button>
    <span>{number.format(page)} / {number.format(last)}</span>
    <button type="button" className={secondary} disabled={page >= last} onClick={() => setPage(page+1)}>{common.next}</button>
  </div> : null;
}

function SkuPicker({ selected, select, locked }: { selected?: DemandSKU; select: (sku: DemandSKU) => void; locked?: boolean }) {
  const { nav, common } = useLabels();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [products, setProducts] = useState<Page<DemandSKU>>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setProducts(undefined);
    setFailed(false);
    const timer = window.setTimeout(() => demandProducts(q, page, 500).then(
      (result) => { if (current) setProducts(result); },
      () => { if (current) setFailed(true); },
    ), 160);
    return () => { current = false; window.clearTimeout(timer); };
  }, [q, page, retry]);
  const options = products?.items ?? [];
  const shown = selected && !options.some((item) => item.skuId === selected.skuId) ? [selected, ...options] : options;
  return <section className={`${card} flex flex-wrap items-end gap-3`}>
    <Field label={common.search}><input type="search" className={control} value={q} maxLength={120} disabled={locked}
      onChange={(event) => { setQ(event.target.value); setPage(1); }} /></Field>
    <Field label={nav.sku}><select className={control} value={selected?.skuId ?? ''} disabled={locked || !products}
      onChange={(event) => { const item = shown.find((sku) => sku.skuId === Number(event.target.value)); if (item) select(item); }}>
      <option value="" disabled>{nav.sku}</option>{shown.map((item) => <option key={item.skuId} value={item.skuId}>
        {item.skuCode} · {item.skuName}
      </option>)}</select></Field>
    {products && <Pager page={page} size={products.pageSize} count={products.total} setPage={setPage} />}
    {failed ? <><ErrorMessage message={common.error} /><button className={secondary} onClick={() => setRetry(retry+1)}>{common.retry}</button></>
      : !products ? <p role="status" className="text-sm text-slate-600">{common.loading}</p>
      : options.length === 0 ? <p className="text-sm text-slate-600">{common.empty}</p> : null}
  </section>;
}

function Table({ headings, children }: { headings: string[]; children: ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead className="bg-slate-100"><tr>{headings.map((heading) =>
      <th key={heading} scope="col" className={`${cell} whitespace-nowrap`}>{heading}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

function TrendBars({ rows, legend }: { rows: { date: string; values: (number | null)[] }[]; legend: string[] }) {
  const { date, number } = useLabels();
  const max = Math.max(1, ...rows.flatMap(({ values }) => values.map((value) => value ?? 0)));
  const colors = ['bg-sky-600', 'bg-indigo-400'];
  if (!rows.length) return null;
  return <figure className="space-y-2">
    <figcaption className="flex flex-wrap gap-4 text-xs text-slate-700">
      {legend.map((label, index) => <span key={label} className="inline-flex items-center gap-1">
        <span className={`${colors[index]} h-2.5 w-2.5 rounded-sm`} />{label}
      </span>)}
    </figcaption>
    <div aria-hidden="true" className="flex h-24 items-end gap-px overflow-hidden border-b border-slate-200">
      {rows.map((row) => <div key={row.date} className="flex h-full min-w-0 flex-1 items-end gap-px"
        title={`${date.format(new Date(row.date))} · ${row.values.map((value) => value == null ? '—' : number.format(value)).join(' / ')}`}>
        {row.values.map((value, index) => <span key={index} className={`${colors[index]} w-full`}
          style={{ height: value ? `${(value/max)*100}%` : 0 }} />)}
      </div>)}
    </div>
    <div className="flex justify-between text-xs text-slate-600">
      <span>{date.format(new Date(rows[0].date))}</span><span>{date.format(new Date(rows[rows.length-1].date))}</span>
    </div>
  </figure>;
}

function Predictions({ points, baselineTotal, forecastTotal, applyMarketSignals, avgMarketSignalPct }: {
  points: Point[]; baselineTotal: number; forecastTotal: number;
  applyMarketSignals?: boolean; avgMarketSignalPct?: number;
}) {
  const { nav, date, number, integer } = useLabels();
  const baseInt = Math.ceil(baselineTotal);
  const projInt = Math.ceil(forecastTotal);
  const showSignals = Boolean(applyMarketSignals) || points.some((p) => (p.marketSignalPct ?? 0) !== 0);
  const avgSig = avgMarketSignalPct ?? 0;
  return <section className={`${card} space-y-4`}>
    <dl className={`grid gap-2 ${showSignals ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
      {[[nav.baseline, integer.format(baseInt)], [nav.projected, integer.format(projInt)], [nav.delta, `${projInt - baseInt > 0 ? '+' : ''}${integer.format(projInt - baseInt)}`],
        ...(showSignals ? [[nav.avgMarketSignal, `${avgSig > 0 ? '+' : ''}${number.format(avgSig)}%`]] : [])
      ].map(([label, value]) =>
        <div key={String(label)} className="rounded-xl bg-slate-50 p-3"><dt className="text-sm">{label}</dt>
          <dd className="text-xl font-semibold tabular-nums">{value}</dd></div>)}
    </dl>
    <TrendBars rows={points.map((point) => ({ date: point.date, values: [point.baselineQty, point.forecastQty] }))}
      legend={[nav.baseline, nav.projected]} />
    <div className="max-h-[27rem] overflow-auto">
      <Table headings={showSignals
        ? [nav.day, nav.baseline, nav.marketSignalCol, nav.projected, nav.delta, nav.signalDriversCol]
        : [nav.day, nav.baseline, nav.projected, nav.delta]}>
        {points.map((point) => {
          const sigPct = point.marketSignalPct ?? 0;
          const drivers = point.signalDrivers ?? [];
          return <tr key={point.date} className="border-t border-slate-100">
            <td className={cell}>{date.format(new Date(point.date))}</td>
            <td className={cell}>{number.format(point.baselineQty)}</td>
            {showSignals && <td className={`${cell} tabular-nums font-medium ${sigPct > 0 ? 'text-emerald-700' : sigPct < 0 ? 'text-amber-700' : 'text-slate-500'}`}>
              {sigPct > 0 ? '+' : ''}{number.format(sigPct)}%
            </td>}
            <td className={cell}>{number.format(point.forecastQty)}</td>
            <td className={cell}>{number.format(point.forecastQty - point.baselineQty)}</td>
            {showSignals && <td className={cell}>
              {drivers.length > 0 ? <div className="flex flex-wrap gap-1">
                {drivers.map((d, idx) => <span key={idx} title={d.note}
                  className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                  {nav.signalChannels[d.channel]}: {d.impactPct > 0 ? '+' : ''}{number.format(d.impactPct)}%
                </span>)}
              </div> : <span className="text-xs text-slate-400">—</span>}
            </td>}
          </tr>;
        })}
      </Table>
    </div>
  </section>;
}

function MarketSignalsPanel() {
  const { nav, common, number } = useLabels();
  const [status, setStatus] = useState<SignalStatus>();
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [syncWarn, setSyncWarn] = useState('');
  const [showCsv, setShowCsv] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; errors: { row: number; message: string }[] }>();

  const loadStatus = () => {
    getSignalStatus().then(setStatus, () => {});
  };
  useEffect(() => { loadStatus(); }, []);

  async function handleSync() {
    if (syncing) return;
    setSyncing(true); setSyncMsg(''); setSyncWarn('');
    try {
      const res = await syncMarketSignals();
      setSyncMsg(`${nav.signalChannels.WEATHER}: ${res.weatherDays}d · ${nav.signalChannels.CALENDAR}: ${res.calendarSignals}`);
      if (res.warning) setSyncWarn(res.warning);
      loadStatus();
    } catch {
      setSyncWarn(common.error);
    } finally {
      setSyncing(false);
    }
  }

  function downloadTemplate() {
    if (!status?.sampleCsv) return;
    const blob = new Blob([status.sampleCsv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'market_signals_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file || importing) return;
    setImporting(true); setImportResult(undefined);
    try {
      const text = await file.text();
      const res = await importSignalsCsv(text);
      setImportResult(res);
      loadStatus();
    } catch {
      setImportResult({ imported: 0, errors: [{ row: 0, message: common.error }] });
    } finally {
      setImporting(false);
    }
  }

  return <section className={`${card} space-y-3`}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-slate-900">{nav.marketSignalsTitle}</h2>
        {status && <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span>{nav.signalChannels.WEATHER}: <strong>{number.format(status.byChannel.WEATHER)}</strong></span>
          <span>{nav.signalChannels.TREND}: <strong>{number.format(status.byChannel.TREND)}</strong></span>
          <span>{nav.signalChannels.CALENDAR}: <strong>{number.format(status.byChannel.CALENDAR)}</strong></span>
          {status.spikeCount > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
            {nav.spikeAlert}: {number.format(status.spikeCount)} (≥ {number.format(status.spikeThreshold)}%)
          </span>}
          {status.lastSyncedAt && <span>{nav.lastSynced}: {new Date(status.lastSyncedAt).toLocaleString()}</span>}
        </div>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={syncing} onClick={handleSync}>
          {syncing ? nav.syncingSignals : nav.syncSignals}
        </button>
        <button type="button" className={secondary} onClick={() => setShowCsv((v) => !v)}>
          {nav.importSignalsCsv}
        </button>
      </div>
    </div>
    {syncMsg && <p className="text-xs text-emerald-700">{syncMsg}</p>}
    {syncWarn && <p className="text-xs text-amber-700">{syncWarn}</p>}
    {showCsv && <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" accept=".csv,text/csv" disabled={importing} className="text-sm"
          onChange={(e) => handleFileUpload(e.target.files?.[0])} />
        <button type="button" className={secondary} onClick={downloadTemplate}>{nav.downloadSampleCsv}</button>
      </div>
      {importResult && <div className="text-xs space-y-1">
        <p className="font-medium text-emerald-700">{nav.importedRows}: {importResult.imported}</p>
        {importResult.errors.length > 0 && <ul className="list-disc pl-4 text-red-700">
          {importResult.errors.slice(0, 5).map((err, i) => <li key={i}>Row {err.row}: {err.message}</li>)}
        </ul>}
      </div>}
    </div>}
  </section>;
}

export function ForecastPage(props: Props) {
  const labels = useLabels();
  const { nav, common, date, number } = labels;
  const [sku, setSku] = useState<DemandSKU>();
  const [cutoff, setCutoff] = useState('');
  const [period, setPeriod] = useState(7);
  const [applyMarketSignals, setApplyMarketSignals] = useState(true);
  const [result, setResult] = useState<{ output: ForecastResult; input: ForecastInput }>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [caseSaving, setCaseSaving] = useState(false);
  const [caseError, setCaseError] = useState('');
  const navigate = useNavigate();

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sku || busy || caseSaving) return;
    const values = new FormData(event.currentTarget);
    const start = String(values.get('start') ?? '') || null;
    const end = String(values.get('end') ?? '') || null;
    setFailure(''); setCaseError(''); setResult(undefined);
    if (Boolean(start) !== Boolean(end) || (start && end && start > end)) {
      setFailure(nav.invalidEvent);
      return;
    }
    const input: ForecastInput = { skuId: sku.skuId, asOfDate: String(values.get('cutoff') ?? '') || null,
      horizonDays: Number(values.get('period')), method: String(values.get('method')) as Method,
      adjustmentPct: Number(values.get('adjustment')), eventStart: start, eventEnd: end, applyMarketSignals };
    setBusy(true);
    try {
      const output = await previewForecast(input);
      setResult({ output, input: { ...input, asOfDate: output.asOfDate } });
    } catch (error) { setFailure(errorText(error, labels)); }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!result || caseSaving || busy) return;
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    if (!name) { setCaseError(nav.invalidName); return; }
    setCaseSaving(true); setCaseError('');
    try {
      const saved = await saveScenario(name, result.input);
      navigate(`/forecast/scenarios/${saved.scenarioId}`);
    } catch (error) { setCaseError(errorText(error, labels, common.saveError)); }
    finally { setCaseSaving(false); }
  }
  const output = result?.output;

  return <Screen {...props} title={nav.forecast}>
    <MarketSignalsPanel />
    <SkuPicker selected={sku} locked={busy || caseSaving} select={(value) => {
      setSku(value); setCutoff(value.lastDate ?? ''); setPeriod(7); setResult(undefined); setFailure(''); setCaseError('');
    }} />
    {sku && !sku.lastDate && <ErrorMessage message={nav.noHistory} />}
    {sku?.lastDate && (() => {
      const base = cutoff || sku.lastDate;
      const days = Math.min(180, Math.max(1, Number.isFinite(period) ? period : 7));
      const shift = (iso: string, offset: number) => {
        const d = new Date(`${iso}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() + offset);
        return d.toISOString().slice(0, 10);
      };
      const winStart = shift(base, 1);
      const winEnd = shift(base, days);
      return <form className={`${card} space-y-4`} key={sku.skuId} onSubmit={run}>
        <fieldset className="flex flex-wrap gap-3" disabled={busy || caseSaving}>
          <Field label={nav.cutoff}><input type="date" name="cutoff" className={control} min={sku.firstDate ?? undefined}
            max={sku.lastDate} value={base} onChange={(e) => setCutoff(e.target.value)} required /></Field>
          <Field label={nav.period}><input name="period" className={`${control} w-28`} type="number" min="1" max="180"
            value={period} onChange={(e) => setPeriod(Number(e.target.value) || 1)} required /></Field>
          <Field label={nav.method}><select name="method" className={control} defaultValue="MEAN_28">
            {methods.map((method) => <option key={method} value={method}>{nav.methods[method]}</option>)}</select></Field>
        </fieldset>
        <p className="text-xs text-slate-600">{nav.forecastWindow}: <strong>{date.format(new Date(winStart))} – {date.format(new Date(winEnd))}</strong></p>
        <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
          <input type="checkbox" className="h-4 w-4 rounded border-slate-300" checked={applyMarketSignals}
            onChange={(e) => setApplyMarketSignals(e.target.checked)} disabled={busy || caseSaving} />
          <span>{nav.applyMarketSignals}</span>
        </label>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <p className="text-sm font-semibold text-slate-800">{nav.eventSection}</p>
          <fieldset className="flex flex-wrap gap-3" disabled={busy || caseSaving}>
            <Field label={nav.adjustment}><input name="adjustment" className={`${control} w-28`} type="number" min="-100" max="300" step="0.1" defaultValue="0" required /></Field>
            <Field label={nav.eventStart}><input name="start" className={control} type="date" min={winStart} max={winEnd} /></Field>
            <Field label={nav.eventEnd}><input name="end" className={control} type="date" min={winStart} max={winEnd} /></Field>
          </fieldset>
        </div>
        <button className={primary} disabled={busy || caseSaving}>{busy ? common.loading : nav.run}</button>
        {failure && <ErrorMessage message={failure} />}
      </form>;
    })()}
    {output && <>
      <div className="text-sm text-slate-600">
        <strong>{output.sku.skuCode} · S01 · {nav.methods[output.method]}</strong>
        <p>{nav.training} · {date.format(new Date(output.trainingStart))} – {date.format(new Date(output.asOfDate))}</p>
        <p>{nav.latest} · {date.format(new Date(output.latestDataDate))}</p>
      </div>
      <Predictions {...output} />
      <section className={`${card} space-y-3`}>
        <h2 className="font-semibold">{nav.history}</h2>
        <p className="text-xs text-slate-600">{nav.sourceNote}</p>
        <TrendBars rows={output.history.map((point) => ({ date: point.date, values: [point.qty] }))} legend={[nav.sales]} />
        <details><summary className="cursor-pointer text-sm font-medium">{common.details}</summary>
          <Table headings={[nav.day, nav.sales]}>
            {output.history.map((point) => <tr key={point.date} className="border-t border-slate-100">
              <td className={cell}>{date.format(new Date(point.date))}</td><td className={cell}>{point.qty == null ? '—' : number.format(point.qty)}</td>
            </tr>)}
          </Table>
        </details>
      </section>
      <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={save}>
        <Field label={nav.name}><input name="name" className={control} maxLength={80} required disabled={caseSaving} /></Field>
        <button disabled={caseSaving} className={primary}>{caseSaving ? common.loading : nav.saveScenario}</button>
        {caseError && <ErrorMessage message={caseError} />}
      </form>
    </>}
  </Screen>;
}

export function EvaluationPage(props: Props) {
  const labels = useLabels();
  const { nav, common, date, number, percent } = labels;
  const [tab, setTab] = useState<'sku' | 'category'>('sku');
  const [sku, setSku] = useState<DemandSKU>();
  const [result, setResult] = useState<Evaluation>();
  const [catResult, setCatResult] = useState<CategoryEvaluation>();
  const [chartMethod, setChartMethod] = useState<Method>('MEAN_28');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sku || busy) return;
    const count = Number(new FormData(event.currentTarget).get('days'));
    setBusy(true); setFailure(''); setResult(undefined);
    try { const ev = await evaluateForecast(sku.skuId, count); setResult(ev); if (ev.bestMethod) setChartMethod(ev.bestMethod); }
    catch (error) { setFailure(errorText(error, labels)); }
    finally { setBusy(false); }
  }
  async function runCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const count = Number(new FormData(event.currentTarget).get('days'));
    setBusy(true); setFailure(''); setCatResult(undefined);
    try { setCatResult(await evaluateByCategory(count)); }
    catch (error) { setFailure(errorText(error, labels)); }
    finally { setBusy(false); }
  }
  const rate = (value: number | null) => value == null ? '—' : percent.format(value/100);
  return <Screen {...props} title={nav.evaluation}>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={tab === 'sku' ? primary : secondary} onClick={() => { setTab('sku'); setFailure(''); }}>{nav.tabBySku}</button>
      <button type="button" className={tab === 'category' ? primary : secondary} onClick={() => { setTab('category'); setFailure(''); }}>{nav.tabByCategory}</button>
    </div>
    {tab === 'sku' ? <>
      <SkuPicker selected={sku} locked={busy} select={(value) => {
        setSku(value); setResult(undefined); setFailure('');
      }} />
      {sku && !sku.lastDate && <ErrorMessage message={nav.noHistory} />}
      {sku?.lastDate && <form onSubmit={run} className={`${card} flex flex-wrap items-end gap-3`}>
        <Field label={nav.testDays}><select className={control} name="days" defaultValue="14" disabled={busy}>
          {[7,14,21,30,90,180].map((days) => <option key={days} value={days}>{nav.testOptions[days] ?? days}</option>)}</select></Field>
        <button className={primary} disabled={busy}>{busy ? common.loading : nav.runEvaluation}</button>
        {failure && <ErrorMessage message={failure} />}
      </form>}
      {result && <>
        <section className={`${card} space-y-3`}>
          <h2 className="font-semibold">{result.sku.skuCode} · {nav.holdout}</h2>
          <p className="text-sm">{date.format(new Date(result.firstDate))} – {date.format(new Date(result.lastDate))} · {nav.cutoff} {date.format(new Date(result.trainingEnd))}</p>
          <p className="text-xs text-slate-600">{nav.testNote}</p>
          <Table headings={[nav.method, nav.mae, nav.wape, nav.bias]}>
            {result.metrics.map((metric) => {
              const isBest = result.bestMethod === metric.method;
              return <tr key={metric.method} className={`border-t border-slate-100 ${isBest ? 'bg-emerald-50/50' : ''}`}>
                <td className={cell}>
                  <span className="font-medium">{nav.methods[metric.method]}</span>
                  {isBest && <span className="ml-2 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">{nav.bestMethod}</span>}
                </td>
                <td className={cell}>{number.format(metric.mae)}</td>
                <td className={cell}>{rate(metric.wapePct)}</td>
                <td className={cell}>{rate(metric.biasPct)}</td>
              </tr>;
            })}
          </Table>
          {result.metrics.some((metric) => metric.wapePct == null) && <p className="text-sm text-slate-600">{nav.zeroVolume}</p>}
        </section>
        <section className={`${card} space-y-3`}>
          <Field label={nav.method}><select className={`${control} w-fit`} value={chartMethod}
            onChange={(event) => setChartMethod(event.target.value as Method)}>
            {methods.map((method) => <option key={method} value={method}>{nav.methods[method]}</option>)}</select></Field>
          <TrendBars legend={[nav.actual, nav.methods[chartMethod]]} rows={result.points.map((point) =>
            ({ date: point.date, values: [point.actualQty, point.predicted[chartMethod]] }))} />
          <Table headings={[nav.day, nav.actual, nav.methods[chartMethod]]}>
            {result.points.map((point) => <tr key={point.date} className="border-t border-slate-100">
              <td className={cell}>{date.format(new Date(point.date))}</td><td className={cell}>{number.format(point.actualQty)}</td>
              <td className={cell}>{number.format(point.predicted[chartMethod])}</td>
            </tr>)}
          </Table>
        </section>
      </>}
    </> : <>
      <form onSubmit={runCategory} className={`${card} flex flex-wrap items-end gap-3`}>
        <Field label={nav.testDays}><select className={control} name="days" defaultValue="30" disabled={busy}>
          {[7,14,21,30,90,180].map((days) => <option key={days} value={days}>{nav.testOptions[days] ?? days}</option>)}</select></Field>
        <button className={primary} disabled={busy}>{busy ? common.loading : nav.runEvaluation}</button>
        {failure && <ErrorMessage message={failure} />}
      </form>
      {catResult && <section className={`${card} space-y-3`}>
        <div className="text-sm text-slate-600">
          <strong>{nav.tabByCategory} · {nav.testOptions[catResult.testDays] ?? catResult.testDays}</strong>
          <p>{date.format(new Date(catResult.firstDate))} – {date.format(new Date(catResult.lastDate))} · {nav.cutoff} {date.format(new Date(catResult.trainingEnd))}</p>
        </div>
        <Table headings={[nav.category, nav.skuCount, nav.method, nav.mae, nav.wape, nav.bias]}>
          {catResult.items.flatMap((cat) => cat.metrics.map((metric, idx) => {
            const isBest = cat.bestMethod === metric.method;
            return <tr key={`${cat.category}-${metric.method}`} className={`border-t border-slate-100 ${isBest ? 'bg-emerald-50/50' : ''}`}>
              <td className={`${cell} font-semibold`}>{idx === 0 ? cat.category : ''}</td>
              <td className={cell}>{idx === 0 ? number.format(cat.skuCount) : ''}</td>
              <td className={cell}>
                <span>{nav.methods[metric.method]}</span>
                {isBest && <span className="ml-2 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">{nav.bestMethod}</span>}
              </td>
              <td className={cell}>{number.format(metric.mae)}</td>
              <td className={cell}>{rate(metric.wapePct)}</td>
              <td className={cell}>{rate(metric.biasPct)}</td>
            </tr>;
          }))}
        </Table>
      </section>}
    </>}
  </Screen>;
}

export function ScenariosPage(props: Props) {
  const labels = useLabels();
  const { nav, common, date, number, integer } = labels;
  const [page, setPage] = useState(1);
  const [cases, setCases] = useState<Page<Scenario>>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [leftId, setLeftId] = useState<number | ''>('');
  const [rightId, setRightId] = useState<number | ''>('');
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState('');
  const [comparison, setComparison] = useState<ScenarioComparison>();
  useEffect(() => {
    let live = true;
    setCases(undefined); setFailed(false);
    listScenarios(page).then((value) => {
      if (!live) return;
      setCases(value);
      if (value.items.length >= 2) {
        setLeftId((prev) => prev || value.items[0].scenarioId);
        setRightId((prev) => prev || value.items[1].scenarioId);
      }
    }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [page, retry]);

  async function runCompare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!leftId || !rightId || comparing) return;
    setComparing(true); setCompareError(''); setComparison(undefined);
    try { setComparison(await compareScenarios(Number(leftId), Number(rightId))); }
    catch (error) { setCompareError(errorText(error, labels)); }
    finally { setComparing(false); }
  }

  const isPlanner = props.user.role === 'DEMAND_PLANNER';
  const signed = (v: number) => `${v > 0 ? '+' : ''}${integer.format(v)}`;
  return <Screen {...props} title={nav.scenarios}>
    {isPlanner && <Link className={secondary} to="/forecast/demand">{nav.forecast}</Link>}
    <section className={card}>
      {failed ? <><ErrorMessage message={common.error} /><button className={secondary} onClick={() => setRetry(retry+1)}>{common.retry}</button></>
        : !cases ? <p role="status">{common.loading}</p>
        : !cases.items.length ? <p>{nav.noCases}</p>
        : <Table headings={[nav.name, common.sku, nav.createdBy, nav.cutoff, nav.period, nav.adjustment]}>
          {cases.items.map((item) => <tr key={item.scenarioId} className="border-t border-slate-100">
            <td className={cell}><Link className="font-semibold text-blue-700 hover:underline" to={String(item.scenarioId)}>{item.name}</Link></td>
            <td className={cell}>{item.skuCode}</td>
            <td className={cell}>{item.createdByUsername ?? '—'}</td>
            <td className={cell}>{date.format(new Date(item.asOfDate))}</td>
            <td className={cell}>{number.format(item.horizonDays)}</td>
            <td className={cell}>{number.format(item.adjustmentPct)}%</td>
          </tr>)}
        </Table>}
    </section>
    {cases && cases.items.length >= 2 && (
      <section className={`${card} space-y-4`}>
        <h2 className="font-semibold text-slate-900">{nav.compareScenarios}</h2>
        <form className="flex flex-wrap items-end gap-3" onSubmit={runCompare}>
          <Field label={nav.scenarioA}>
            <select className={control} value={leftId} onChange={(e) => setLeftId(Number(e.target.value))} disabled={comparing}>
              {cases.items.map((item) => <option key={item.scenarioId} value={item.scenarioId}>{item.name} ({item.skuCode})</option>)}
            </select>
          </Field>
          <Field label={nav.scenarioB}>
            <select className={control} value={rightId} onChange={(e) => setRightId(Number(e.target.value))} disabled={comparing}>
              {cases.items.map((item) => <option key={item.scenarioId} value={item.scenarioId}>{item.name} ({item.skuCode})</option>)}
            </select>
          </Field>
          <button className={primary} disabled={comparing || !leftId || !rightId}>{comparing ? common.loading : nav.compareRun}</button>
          {compareError && <ErrorMessage message={compareError} />}
        </form>
        {comparison && (
          <Table headings={['', comparison.left.name, comparison.right.name, nav.diffLabel]}>
            <tr className="border-t border-slate-100">
              <td className={`${cell} font-medium`}>{common.sku}</td>
              <td className={cell}>{comparison.left.skuCode}</td>
              <td className={cell}>{comparison.right.skuCode}</td>
              <td className={cell}>{comparison.diff.sameSku ? '—' : '≠'}</td>
            </tr>
            <tr className="border-t border-slate-100">
              <td className={`${cell} font-medium`}>{nav.method}</td>
              <td className={cell}>{nav.methods[comparison.left.method]}</td>
              <td className={cell}>{nav.methods[comparison.right.method]}</td>
              <td className={cell}>{comparison.diff.sameMethod ? '—' : '≠'}</td>
            </tr>
            <tr className="border-t border-slate-100">
              <td className={`${cell} font-medium`}>{nav.period}</td>
              <td className={cell}>{integer.format(comparison.left.horizonDays)}</td>
              <td className={cell}>{integer.format(comparison.right.horizonDays)}</td>
              <td className={cell}>{signed(comparison.diff.horizonDiff)}</td>
            </tr>
            <tr className="border-t border-slate-100">
              <td className={`${cell} font-medium`}>{nav.adjustment}</td>
              <td className={cell}>{number.format(comparison.left.adjustmentPct)}%</td>
              <td className={cell}>{number.format(comparison.right.adjustmentPct)}%</td>
              <td className={cell}>{comparison.diff.adjustmentDiff > 0 ? '+' : ''}{number.format(comparison.diff.adjustmentDiff)}%</td>
            </tr>
            <tr className="border-t border-slate-100">
              <td className={`${cell} font-medium`}>{nav.baseline}</td>
              <td className={cell}>{integer.format(comparison.left.baselineTotal)}</td>
              <td className={cell}>{integer.format(comparison.right.baselineTotal)}</td>
              <td className={cell}>{signed(comparison.diff.baselineTotalDiff)}</td>
            </tr>
            <tr className="border-t border-slate-100 bg-slate-50 font-semibold">
              <td className={cell}>{nav.projected}</td>
              <td className={cell}>{integer.format(comparison.left.forecastTotal)}</td>
              <td className={cell}>{integer.format(comparison.right.forecastTotal)}</td>
              <td className={cell}>{signed(comparison.diff.forecastTotalDiff)}</td>
            </tr>
          </Table>
        )}
      </section>
    )}
    {cases && <Pager page={page} count={cases.total} size={cases.pageSize} setPage={setPage} />}
  </Screen>;
}

export function ScenarioPage(props: Props) {
  const labels = useLabels();
  const { nav, common, date, number } = labels;
  const { id } = useParams();
  const [item, setItem] = useState<ScenarioDetail>();
  const [failed, setFailed] = useState(false);
  const [renameError, setRenameError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setItem(undefined); setFailed(false);
    readScenario(Number(id)).then((value) => { if (live) setItem(value); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [id,retry]);
  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || busy) return;
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    setSaved(false);
    if (!name) { setRenameError(nav.invalidName); return; }
    setBusy(true); setRenameError('');
    try {
      const renamed = await renameScenario(item.scenarioId,name);
      setItem({ ...item, name: renamed.name }); setSaved(true);
    } catch (error) { setRenameError(errorText(error, labels, common.saveError)); }
    finally { setBusy(false); }
  }
  return <Screen {...props} title={item?.name ?? nav.inspect}>
    <Link className={secondary} to="/forecast/scenarios">← {nav.scenarios}</Link>
    {failed ? <><ErrorMessage message={common.error} /><button className={secondary} onClick={() => setRetry(retry+1)}>{common.retry}</button></>
      : !item ? <p role="status">{common.loading}</p> : <>
        <section className={`${card} space-y-3`}>
          <p className="font-semibold">{item.skuCode} · {item.skuName} · S01</p>
          <p className="text-sm">{nav.cutoff} · {date.format(new Date(item.asOfDate))} · {nav.methods[item.method]}</p>
          {item.createdByUsername && <p className="text-sm">{nav.createdBy} · {item.createdByUsername}</p>}
          <p className="text-sm">{nav.adjustment} · {number.format(item.adjustmentPct)}%</p>
          <p className="text-sm">{nav.marketSignalCol} · {item.applyMarketSignals ? `${nav.signalApplied} (${(item.avgMarketSignalPct ?? 0) > 0 ? '+' : ''}${number.format(item.avgMarketSignalPct ?? 0)}%)` : nav.signalNotApplied}</p>
          {item.eventStart && item.eventEnd && <p className="text-sm">{nav.event} · {date.format(new Date(item.eventStart))} – {date.format(new Date(item.eventEnd))}</p>}
          {props.user.role === 'DEMAND_PLANNER' && <form className="flex flex-wrap items-end gap-3" onSubmit={rename}>
            <Field label={nav.name}><input className={control} name="name" defaultValue={item.name} required maxLength={80} disabled={busy} /></Field>
            <button className={secondary} disabled={busy}>{busy ? common.loading : nav.rename}</button>
            {saved && <p role="status" className="text-sm text-emerald-700">{common.saved}</p>}
            {renameError && <ErrorMessage message={renameError} />}
          </form>}
        </section>
        <Predictions {...item} />
      </>}
  </Screen>;
}
