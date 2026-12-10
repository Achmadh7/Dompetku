import { Capacitor } from '@capacitor/core'
import { CheckCircle2, Download, FileSpreadsheet } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { AnimatedNumber } from '../components/AnimatedNumber'
import { StateErrorCard, StateLoadingCard } from '../components/StateViews'
import { useAsyncData } from '../hooks/useAsyncData'
import { useDompetku } from '../hooks/useDompetkuData'
import { getCurrentMonthPeriod } from '../lib/formatters'
import { getActiveUserTimezone } from '../lib/timezone'
import { fetchBills } from '../services/billService'
import { fetchBudgetOverview } from '../services/budgetService'
import {
  buildExcelFileName,
  computeReportStats,
  filterReportTransactions,
  getDefaultCustomRangeKeys,
  openExportedExcelFile,
  resolveReportRange,
  saveExcelReport,
  type ReportPreset,
  type ReportTxTypeFilter,
} from '../services/excelReportService'
import { fetchGoals } from '../services/goalService'
import { fetchInstallments } from '../services/installmentService'
import { showToast } from '../services/toastService'
import { fetchTransactionsInRange } from '../services/transactionService'
import { fetchWallets } from '../services/walletService'

const PRESET_OPTIONS: ReadonlyArray<{ id: ReportPreset; label: string }> = [
  { id: 'this_month', label: 'Bulan Ini' },
  { id: 'last_month', label: 'Bulan Lalu' },
  { id: 'last_3_months', label: '3 Bulan' },
  { id: 'this_year', label: 'Tahun Ini' },
  { id: 'custom', label: 'Kustom' },
]

export function ReportsPage() {
  const { refreshNonce } = useDompetku()
  const isNativePlatform = Capacitor.isNativePlatform()
  const timeZone = getActiveUserTimezone()
  const initialCustom = useMemo(() => getDefaultCustomRangeKeys(new Date(), timeZone), [timeZone])

  const [preset, setPreset] = useState<ReportPreset>('this_month')
  const [customStart, setCustomStart] = useState(initialCustom.startKey)
  const [customEnd, setCustomEnd] = useState(initialCustom.endKey)
  const [walletId, setWalletId] = useState('all')
  const [typeFilter, setTypeFilter] = useState<ReportTxTypeFilter>('all')
  const [includeWalletsAndGoals, setIncludeWalletsAndGoals] = useState(true)
  const [includeBudgetsAndBills, setIncludeBudgetsAndBills] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [lastExport, setLastExport] = useState<{
    fileName: string
    savedPath?: string
    contentUri?: string
  } | null>(null)

  const rangeState = useMemo(() => {
    try {
      return {
        range: resolveReportRange(preset, customStart, customEnd, new Date(), timeZone),
        error: null as string | null,
      }
    } catch (err) {
      return {
        range: null,
        error: err instanceof Error ? err.message : 'Rentang tanggal tidak valid.',
      }
    }
  }, [preset, customStart, customEnd, timeZone])

  const walletsState = useAsyncData(
    () => fetchWallets(true),
    [refreshNonce],
    'wallets:all',
  )

  const rangeStartKey = rangeState.range?.startDateKey ?? 'invalid'
  const rangeEndKey = rangeState.range?.endDateKey ?? 'invalid'

  const txState = useAsyncData(
    async () => {
      if (!rangeState.range) return []
      return fetchTransactionsInRange(rangeState.range.startDate, rangeState.range.endDateExclusive)
    },
    [rangeStartKey, rangeEndKey, refreshNonce],
    `reports:tx:${rangeStartKey}:${rangeEndKey}`,
  )

  const reportBudgetPeriod = useMemo(() => {
    const endKey = rangeState.range?.endDateKey
    if (!endKey) return getCurrentMonthPeriod()
    const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(endKey)
    if (!match) return getCurrentMonthPeriod()
    return { year: Number(match[1]), month: Number(match[2]) }
  }, [rangeState.range?.endDateKey])

  const supplementalState = useAsyncData(
    async () => {
      const [goals, budgetOverview, bills, installments] = await Promise.all([
        includeWalletsAndGoals ? fetchGoals() : Promise.resolve([]),
        includeBudgetsAndBills ? fetchBudgetOverview(reportBudgetPeriod) : Promise.resolve(null),
        includeBudgetsAndBills ? fetchBills() : Promise.resolve([]),
        includeBudgetsAndBills ? fetchInstallments() : Promise.resolve([]),
      ])
      return { goals, budgetOverview, bills, installments }
    },
    [
      reportBudgetPeriod.year,
      reportBudgetPeriod.month,
      includeWalletsAndGoals,
      includeBudgetsAndBills,
      refreshNonce,
    ],
    `reports:supp:${reportBudgetPeriod.year}-${reportBudgetPeriod.month}:${Number(includeWalletsAndGoals)}:${Number(includeBudgetsAndBills)}`,
  )

  // Clear stale wallet selection when filtered wallet no longer exists.
  useEffect(() => {
    if (walletId === 'all' || !walletsState.data) return
    if (!walletsState.data.some((w) => w.id === walletId)) {
      setWalletId('all')
    }
  }, [walletId, walletsState.data])

  const filteredTx = useMemo(
    () => filterReportTransactions(txState.data ?? [], walletId, typeFilter),
    [txState.data, walletId, typeFilter],
  )

  const stats = useMemo(
    () =>
      computeReportStats(
        filteredTx,
        walletsState.data ?? [],
        walletId,
        rangeState.range?.effectiveDays ?? 1,
      ),
    [filteredTx, walletsState.data, walletId, rangeState.range?.effectiveDays],
  )

  const walletFilterLabel = useMemo(() => {
    if (walletId === 'all') return 'Semua Dompet'
    return walletsState.data?.find((w) => w.id === walletId)?.name ?? 'Dompet Terpilih'
  }, [walletId, walletsState.data])

  const selectedSheets = useMemo(() => {
    const names = ['Ringkasan', 'Transaksi']
    if (includeWalletsAndGoals) names.push('Dompet & Target')
    if (includeBudgetsAndBills) names.push('Anggaran & Kewajiban')
    return names
  }, [includeWalletsAndGoals, includeBudgetsAndBills])

  const isLoading =
    (walletsState.loading && !walletsState.data) ||
    (txState.loading && !txState.data) ||
    (supplementalState.loading && !supplementalState.data)

  const loadError = walletsState.error || txState.error

  async function handleExport() {
    if (!rangeState.range || exporting) return
    setExporting(true)
    try {
      const result = await saveExcelReport({
        periodLabel: rangeState.range.label,
        startDateKey: rangeState.range.startDateKey,
        endDateKey: rangeState.range.endDateKey,
        effectiveDays: rangeState.range.effectiveDays,
        timeZone,
        walletFilterLabel,
        walletId,
        typeFilter,
        transactions: txState.data ?? [],
        wallets: walletsState.data ?? [],
        goals: supplementalState.data?.goals ?? [],
        budgetOverview: supplementalState.data?.budgetOverview ?? null,
        bills: supplementalState.data?.bills ?? [],
        installments: supplementalState.data?.installments ?? [],
        includeWalletsAndGoals,
        includeBudgetsAndBills,
      })
      setLastExport({
        fileName: result.fileName,
        savedPath: result.savedPath,
        contentUri: result.contentUri,
      })
      showToast({
        tone: 'success',
        title: result.method === 'native' ? 'Laporan Excel tersimpan di HP' : 'Laporan Excel siap',
        description: result.savedPath
          ? `Tersimpan di ${result.savedPath}`
          : `${result.fileName} (${result.stats.transactionCount} transaksi)`,
        action: result.contentUri
          ? {
              label: 'Buka',
              onClick: () => {
                void openExportedExcelFile(result.contentUri!).catch((openErr) => {
                  showToast({
                    tone: 'error',
                    title: 'Tidak dapat membuka berkas',
                    description:
                      openErr instanceof Error
                        ? openErr.message
                        : 'Buka berkas melalui aplikasi File di folder Download/Dompetku.',
                  })
                })
              },
            }
          : undefined,
      })
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return
      }
      showToast({
        tone: 'error',
        title: 'Gagal mengekspor Excel',
        description: err instanceof Error ? err.message : 'Terjadi kendala saat membuat berkas .xlsx.',
      })
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="report-layout">
      <section className="glass-card card-pad stack-col auth-stagger-1" aria-label="Pengaturan ekspor Excel">
        <div className="report-card-head">
          <h2 className="report-card-title">Pengaturan Laporan</h2>
          {isNativePlatform && (
            <p className="report-card-sub">
              Pilih periode, filter data, dan sheet tambahan sebelum mengunduh berkas Excel.
            </p>
          )}
        </div>

        <div className="field">
          <span className="field-label">Periode Laporan</span>
          <div className="report-preset-row" role="group" aria-label="Pilihan periode laporan">
            {PRESET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`chip-btn report-preset-chip${preset === opt.id ? ' active' : ''}`}
                aria-pressed={preset === opt.id}
                onClick={() => {
                  setPreset(opt.id)
                  setLastExport(null)
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="report-filter-grid">
            <div className="field">
              <label className="field-label" htmlFor="report-custom-start">
                Dari Tanggal
              </label>
              <input
                id="report-custom-start"
                type="date"
                className="input"
                value={customStart}
                onChange={(e) => {
                  setCustomStart(e.target.value)
                  setLastExport(null)
                }}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="report-custom-end">
                Sampai Tanggal
              </label>
              <input
                id="report-custom-end"
                type="date"
                className="input"
                value={customEnd}
                onChange={(e) => {
                  setCustomEnd(e.target.value)
                  setLastExport(null)
                }}
              />
            </div>
          </div>
        )}

        {rangeState.error && (
          <div className="error-box" role="alert">
            {rangeState.error}
          </div>
        )}

        <div className="report-filter-grid">
          <div className="field">
            <label className="field-label" htmlFor="report-wallet-select">
              Filter Dompet
            </label>
            <select
              id="report-wallet-select"
              className="select"
              value={walletId}
              onChange={(e) => {
                setWalletId(e.target.value)
                setLastExport(null)
              }}
            >
              <option value="all">Semua Dompet</option>
              {(walletsState.data ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                  {w.isArchived ? ' (Diarsipkan)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="report-type-select">
              Jenis Transaksi
            </label>
            <select
              id="report-type-select"
              className="select"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as ReportTxTypeFilter)
                setLastExport(null)
              }}
            >
              <option value="all">Semua Jenis</option>
              <option value="expense">Pengeluaran saja</option>
              <option value="income">Pemasukan saja</option>
              <option value="transfer">Transfer saja</option>
            </select>
          </div>
        </div>

        <div className="field">
          <span className="field-label">Sheet Tambahan</span>
          <div className="report-checks">
            <label className={`report-check-item${includeWalletsAndGoals ? ' checked' : ''}`}>
              <input
                type="checkbox"
                checked={includeWalletsAndGoals}
                onChange={(e) => setIncludeWalletsAndGoals(e.target.checked)}
              />
              <span className="report-check-copy">
                <span className="report-check-title">Sertakan sheet Dompet &amp; Target Tabungan</span>
                <span className="report-check-desc">Saldo semua dompet aktif, arsip, dan progres target</span>
              </span>
            </label>
            <label className={`report-check-item${includeBudgetsAndBills ? ' checked' : ''}`}>
              <input
                type="checkbox"
                checked={includeBudgetsAndBills}
                onChange={(e) => setIncludeBudgetsAndBills(e.target.checked)}
              />
              <span className="report-check-copy">
                <span className="report-check-title">Sertakan sheet Anggaran, Tagihan &amp; Cicilan</span>
                <span className="report-check-desc">Batas anggaran bulan berjalan, tagihan rutin, dan sisa tenor</span>
              </span>
            </label>
          </div>
        </div>
      </section>

      {isLoading ? (
        <StateLoadingCard message="Menghitung pratinjau laporan Excel..." minHeight={240} />
      ) : loadError ? (
        <StateErrorCard
          message={loadError}
          onRetry={() => {
            walletsState.reload()
            txState.reload()
          }}
        />
      ) : (
        <section className="glass-card card-pad stack-col report-preview-card auth-stagger-2" aria-label="Pratinjau laporan">
          <div className="report-preview-head">
            <div className="report-card-head" style={{ minWidth: 0 }}>
              <h2 className="report-card-title">Pratinjau Laporan</h2>
              {isNativePlatform && (
                <p className="report-card-sub">
                  {rangeState.range ? rangeState.range.label : 'Rentang tidak valid'}
                </p>
              )}
            </div>
            <span className="report-count-pill tabular">
              {stats.transactionCount} transaksi · {selectedSheets.length} sheet
            </span>
          </div>

          <div className="report-kpi-grid">
            <div className="metric-box report-kpi-tile">
              <div className="report-kpi-label">Pemasukan</div>
              <div className="tabular report-kpi-value" style={{ color: 'var(--income)' }}>
                <AnimatedNumber value={stats.totalIncome} />
              </div>
            </div>
            <div className="metric-box report-kpi-tile">
              <div className="report-kpi-label">Pengeluaran</div>
              <div className="tabular report-kpi-value" style={{ color: 'var(--expense)' }}>
                <AnimatedNumber value={stats.totalExpense} />
              </div>
            </div>
            <div className="metric-box report-kpi-tile">
              <div className="report-kpi-label">Selisih Bersih</div>
              <div
                className="tabular report-kpi-value"
                style={{ color: stats.netCashflow >= 0 ? 'var(--income)' : 'var(--expense)' }}
              >
                <AnimatedNumber value={stats.netCashflow} />
              </div>
            </div>
            <div className="metric-box report-kpi-tile">
              <div className="report-kpi-label">Saldo Dompet</div>
              <div className="tabular report-kpi-value">
                <AnimatedNumber value={stats.activeWalletBalance} />
              </div>
            </div>
          </div>

          {stats.transactionCount === 0 && (
            <p className="report-empty-hint">
              Belum ada transaksi pada filter ini. File tetap mencakup struktur laporan dan sheet tambahan yang aktif.
            </p>
          )}

          <div className="report-output-meta">
            <div className="report-meta-block">
              <span className="report-meta-label">Sheet dalam berkas</span>
              <div className="report-sheet-list" aria-label="Daftar sheet dalam file Excel">
                {selectedSheets.map((name) => (
                  <span key={name} className="report-sheet-tag">
                    {name}
                  </span>
                ))}
              </div>
            </div>

            {rangeState.range && (
              <div className="report-file-strip">
                <FileSpreadsheet size={16} className="report-file-icon" aria-hidden="true" />
                <span className="mono report-file-name">
                  {buildExcelFileName(rangeState.range.startDateKey, rangeState.range.endDateKey)}
                </span>
              </div>
            )}
          </div>

          {lastExport && (
            <div
              className="report-success-banner"
              role="status"
              style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <CheckCircle2 size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
                <span style={{ overflowWrap: 'anywhere' }}>
                  {lastExport.savedPath
                    ? `Tersimpan di ${lastExport.savedPath}`
                    : `Berhasil membuat ${lastExport.fileName}`}
                </span>
              </span>
              {lastExport.contentUri && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    void openExportedExcelFile(lastExport.contentUri!).catch((openErr) => {
                      showToast({
                        tone: 'error',
                        title: 'Tidak dapat membuka berkas',
                        description:
                          openErr instanceof Error
                            ? openErr.message
                            : 'Buka berkas melalui aplikasi File di folder Download/Dompetku.',
                      })
                    })
                  }}
                >
                  Buka File
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary report-export-btn"
            disabled={!rangeState.range || exporting || txState.loading}
            onClick={() => void handleExport()}
          >
            <Download size={18} aria-hidden="true" />
            {exporting ? 'Menyiapkan file Excel...' : 'Unduh Excel (.xlsx)'}
          </button>
        </section>
      )}
    </div>
  )
}
