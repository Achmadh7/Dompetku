import 'dart:math' as math;

import 'package:fl_chart/fl_chart.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/theme/app_theme.dart';
import '../../../core/data/app_providers.dart';
import '../../../core/utils/currency_formatter.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/utils/icon_color_mapper.dart';
import '../../../core/widgets/month_selector_bar.dart';
import '../../../core/widgets/state_views.dart';
import '../../settings/domain/category.dart';
import '../../transactions/domain/transaction_item.dart';
import '../../transactions/presentation/transaction_form_sheet.dart';
import '../domain/monthly_analytics.dart';

class AnalyticsScreen extends ConsumerWidget {
  const AnalyticsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final period = ref.watch(selectedMonthProvider);
    final summaryAsync = ref.watch(monthlySummaryProvider);
    final trendAsync = ref.watch(cashflowTrendProvider);
    final breakdownType = ref.watch(analyticsCategoryTypeProvider);
    final breakdownAsync = ref.watch(categoryBreakdownProvider);

    final width = MediaQuery.sizeOf(context).width;
    final isWide = width >= 900;

    return RefreshIndicator(
      onRefresh: () async {
        invalidateAllFromWidget(ref);
      },
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          width < 600 ? 16 : 24,
          16,
          width < 600 ? 16 : 24,
          96,
        ),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 1180),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const MonthSelectorBar(),
                const SizedBox(height: 16),
                summaryAsync.when(
                  loading: () => const StateLoadingCard(
                    message: 'Memuat perbandingan bulan...',
                    height: 112,
                  ),
                  error: (error, _) => StateErrorCard(
                    message: error.toString(),
                    onRetry: () => ref.invalidate(monthlySummaryProvider),
                  ),
                  data: (summary) => _ComparisonCard(
                    summary: summary,
                    period: period,
                  ),
                ),
                const SizedBox(height: 16),
                if (isWide)
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        flex: 6,
                        child: _buildTrendSection(ref, trendAsync),
                      ),
                      const SizedBox(width: 20),
                      Expanded(
                        flex: 5,
                        child: _buildBreakdownSection(
                          context,
                          ref,
                          period,
                          breakdownType,
                          breakdownAsync,
                        ),
                      ),
                    ],
                  )
                else ...[
                  _buildTrendSection(ref, trendAsync),
                  const SizedBox(height: 16),
                  _buildBreakdownSection(
                    context,
                    ref,
                    period,
                    breakdownType,
                    breakdownAsync,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildTrendSection(
    WidgetRef ref,
    AsyncValue<List<MonthlyCashflowPoint>> trendAsync,
  ) {
    return trendAsync.when(
      loading: () => const StateLoadingCard(
        message: 'Memuat grafik tren 6 bulan...',
        height: 300,
      ),
      error: (error, _) => StateErrorCard(
        message: error.toString(),
        onRetry: () => ref.invalidate(cashflowTrendProvider),
      ),
      data: (points) => _CashflowTrendCard(points: points),
    );
  }

  Widget _buildBreakdownSection(
    BuildContext context,
    WidgetRef ref,
    MonthPeriod period,
    CategoryType breakdownType,
    AsyncValue<List<CategoryBreakdownItem>> breakdownAsync,
  ) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Proporsi ${breakdownType.label} (${period.shortLabel} ${period.year})',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 12),
            SegmentedButton<CategoryType>(
              segments: const [
                ButtonSegment(
                  value: CategoryType.expense,
                  label: Text('Pengeluaran'),
                ),
                ButtonSegment(
                  value: CategoryType.income,
                  label: Text('Pemasukan'),
                ),
              ],
              selected: {breakdownType},
              onSelectionChanged: (selection) {
                ref
                    .read(analyticsCategoryTypeProvider.notifier)
                    .setType(selection.first);
              },
            ),
            const SizedBox(height: 16),
            breakdownAsync.when(
              loading: () => const Padding(
                padding: EdgeInsets.symmetric(vertical: 40),
                child: Center(
                  child: Column(
                    children: [
                      CircularProgressIndicator(),
                      SizedBox(height: 12),
                      Text('Memuat rincian kategori...'),
                    ],
                  ),
                ),
              ),
              error: (error, _) => StateErrorCard(
                message: error.toString(),
                onRetry: () => ref.invalidate(categoryBreakdownProvider),
              ),
              data: (items) {
                if (items.isEmpty) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 24),
                    child: Column(
                      children: [
                        Icon(
                          Icons.pie_chart_outline_rounded,
                          size: 36,
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                        const SizedBox(height: 10),
                        Text(
                          'Belum ada ${breakdownType.label.toLowerCase()} di ${period.label}',
                          style: Theme.of(context).textTheme.titleSmall,
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Catat transaksi ${breakdownType.label.toLowerCase()} untuk melihat persentase tiap kategori.',
                          style: Theme.of(context).textTheme.bodySmall
                              ?.copyWith(
                                color: Theme.of(
                                  context,
                                ).colorScheme.onSurfaceVariant,
                              ),
                          textAlign: TextAlign.center,
                        ),
                      ],
                    ),
                  );
                }

                return _CategoryBreakdownContent(
                  items: items,
                  period: period,
                  type: breakdownType,
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _ComparisonCard extends StatelessWidget {
  const _ComparisonCard({required this.summary, required this.period});

  final MonthlySummary summary;
  final MonthPeriod period;

  @override
  Widget build(BuildContext context) {
    final fin = context.financeColors;
    final prevLabel = period.previous.label;
    final expenseDiff = summary.expenseChangePercent;
    final incomeDiff = summary.incomeChangePercent;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Perbandingan terhadap $prevLabel',
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 24,
              runSpacing: 12,
              children: [
                _DeltaItem(
                  label: 'Pemasukan',
                  currentAmount: summary.totalIncome,
                  previousAmount: summary.prevMonthIncome,
                  percentDiff: incomeDiff,
                  positiveIsGood: true,
                ),
                _DeltaItem(
                  label: 'Pengeluaran',
                  currentAmount: summary.totalExpense,
                  previousAmount: summary.prevMonthExpense,
                  percentDiff: expenseDiff,
                  positiveIsGood: false,
                ),
              ],
            ),
            if (expenseDiff == null && incomeDiff == null) ...[
              const SizedBox(height: 8),
              Text(
                'Belum ada data pemasukan atau pengeluaran di $prevLabel untuk dihitung persentase perubahannya.',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: fin.mutedText,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _DeltaItem extends StatelessWidget {
  const _DeltaItem({
    required this.label,
    required this.currentAmount,
    required this.previousAmount,
    required this.percentDiff,
    required this.positiveIsGood,
  });

  final String label;
  final double currentAmount;
  final double previousAmount;
  final double? percentDiff;
  final bool positiveIsGood;

  @override
  Widget build(BuildContext context) {
    final fin = context.financeColors;
    final String deltaText;
    final Color color;
    final IconData icon;

    if (percentDiff == null) {
      deltaText = 'Belum ada pembanding';
      color = fin.mutedText;
      icon = Icons.remove_rounded;
    } else if (percentDiff!.abs() < 0.05) {
      deltaText = '0% (sama)';
      color = fin.mutedText;
      icon = Icons.drag_handle_rounded;
    } else {
      final isUp = percentDiff! > 0;
      final prefix = isUp ? 'Naik' : 'Turun';
      deltaText = '$prefix ${percentDiff!.abs().toStringAsFixed(1)}%';
      final isFavorable = positiveIsGood ? isUp : !isUp;
      color = isFavorable ? fin.income : fin.expense;
      icon = isUp ? Icons.arrow_upward_rounded : Icons.arrow_downward_rounded;
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: Theme.of(context).textTheme.labelMedium?.copyWith(
            color: fin.mutedText,
          ),
        ),
        const SizedBox(height: 4),
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              CurrencyFormatter.format(currentAmount),
              style: Theme.of(context).textTheme.titleMedium
                  ?.merge(AppTheme.tabularNumberStyle)
                  .copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(width: 8),
            Icon(icon, size: 16, color: color),
            const SizedBox(width: 2),
            Text(
              deltaText,
              style: Theme.of(context).textTheme.labelMedium?.copyWith(
                color: color,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
        if (previousAmount > 0)
          Text(
            'Bulan lalu: ${CurrencyFormatter.format(previousAmount)}',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: fin.mutedText,
            ),
          ),
      ],
    );
  }
}

class _CashflowTrendCard extends StatelessWidget {
  const _CashflowTrendCard({required this.points});

  final List<MonthlyCashflowPoint> points;

  @override
  Widget build(BuildContext context) {
    final fin = context.financeColors;
    final scheme = Theme.of(context).colorScheme;
    final hasAnyValue = points.any(
      (p) => p.totalIncome > 0 || p.totalExpense > 0,
    );

    double maxVal = 0;
    for (final point in points) {
      maxVal = math.max(maxVal, math.max(point.totalIncome, point.totalExpense));
    }
    final chartMaxY = maxVal <= 0 ? 1000000.0 : maxVal * 1.2;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Pemasukan vs Pengeluaran (6 Bulan Terakhir)',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 16,
              runSpacing: 8,
              children: [
                _LegendDot(color: fin.income, label: 'Pemasukan'),
                _LegendDot(color: fin.expense, label: 'Pengeluaran'),
              ],
            ),
            const SizedBox(height: 18),
            if (!hasAnyValue)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 36),
                child: Text(
                  'Belum ada transaksi pemasukan atau pengeluaran dalam 6 bulan terakhir.',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: fin.mutedText,
                  ),
                  textAlign: TextAlign.center,
                ),
              )
            else
              SizedBox(
                height: 240,
                child: BarChart(
                  BarChartData(
                    maxY: chartMaxY,
                    minY: 0,
                    gridData: FlGridData(
                      show: true,
                      drawVerticalLine: false,
                      horizontalInterval: chartMaxY / 4,
                      getDrawingHorizontalLine: (value) => FlLine(
                        color: scheme.outlineVariant.withValues(alpha: 0.6),
                        strokeWidth: 1,
                      ),
                    ),
                    borderData: FlBorderData(show: false),
                    titlesData: FlTitlesData(
                      topTitles: const AxisTitles(
                        sideTitles: SideTitles(showTitles: false),
                      ),
                      rightTitles: const AxisTitles(
                        sideTitles: SideTitles(showTitles: false),
                      ),
                      leftTitles: AxisTitles(
                        sideTitles: SideTitles(
                          showTitles: true,
                          reservedSize: 56,
                          interval: chartMaxY / 4,
                          getTitlesWidget: (value, meta) {
                            return Text(
                              CurrencyFormatter.formatCompact(value),
                              style: Theme.of(context).textTheme.labelSmall
                                  ?.copyWith(color: fin.mutedText),
                            );
                          },
                        ),
                      ),
                      bottomTitles: AxisTitles(
                        sideTitles: SideTitles(
                          showTitles: true,
                          reservedSize: 28,
                          getTitlesWidget: (value, meta) {
                            final idx = value.toInt();
                            if (idx < 0 || idx >= points.length) {
                              return const SizedBox.shrink();
                            }
                            final p = points[idx];
                            final label = MonthPeriod(
                              year: p.year,
                              month: p.month,
                            ).shortLabel;
                            return Padding(
                              padding: const EdgeInsets.only(top: 6),
                              child: Text(
                                label,
                                style: Theme.of(context).textTheme.labelSmall
                                    ?.copyWith(color: fin.mutedText),
                              ),
                            );
                          },
                        ),
                      ),
                    ),
                    barTouchData: BarTouchData(
                      touchTooltipData: BarTouchTooltipData(
                        getTooltipColor: (_) => scheme.inverseSurface,
                        getTooltipItem: (group, groupIndex, rod, rodIndex) {
                          final p = points[group.x];
                          final monthLabel = MonthPeriod(
                            year: p.year,
                            month: p.month,
                          ).label;
                          final seriesLabel =
                              rodIndex == 0 ? 'Pemasukan' : 'Pengeluaran';
                          return BarTooltipItem(
                            '$monthLabel\n$seriesLabel: ${CurrencyFormatter.format(rod.toY)}',
                            TextStyle(
                              color: scheme.onInverseSurface,
                              fontWeight: FontWeight.w500,
                              fontSize: 12,
                            ),
                          );
                        },
                      ),
                    ),
                    barGroups: [
                      for (int i = 0; i < points.length; i++)
                        BarChartGroupData(
                          x: i,
                          barsSpace: 4,
                          barRods: [
                            BarChartRodData(
                              toY: points[i].totalIncome,
                              color: fin.income,
                              width: 11,
                              borderRadius: const BorderRadius.vertical(
                                top: Radius.circular(4),
                              ),
                            ),
                            BarChartRodData(
                              toY: points[i].totalExpense,
                              color: fin.expense,
                              width: 11,
                              borderRadius: const BorderRadius.vertical(
                                top: Radius.circular(4),
                              ),
                            ),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _LegendDot extends StatelessWidget {
  const _LegendDot({required this.color, required this.label});

  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(3),
          ),
        ),
        const SizedBox(width: 6),
        Text(label, style: Theme.of(context).textTheme.bodySmall),
      ],
    );
  }
}

class _CategoryBreakdownContent extends ConsumerWidget {
  const _CategoryBreakdownContent({
    required this.items,
    required this.period,
    required this.type,
  });

  final List<CategoryBreakdownItem> items;
  final MonthPeriod period;
  final CategoryType type;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final total = items.fold<double>(0, (sum, item) => sum + item.totalAmount);
    final fin = context.financeColors;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          height: 200,
          child: Stack(
            alignment: Alignment.center,
            children: [
              PieChart(
                PieChartData(
                  centerSpaceRadius: 56,
                  sectionsSpace: 2,
                  sections: items.map((item) {
                    final color = IconColorMapper.colorFromHex(item.colorHex);
                    return PieChartSectionData(
                      value: item.totalAmount,
                      color: color,
                      radius: 34,
                      showTitle: false,
                    );
                  }).toList(),
                ),
              ),
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'Total',
                    style: Theme.of(context).textTheme.labelSmall?.copyWith(
                      color: fin.mutedText,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    CurrencyFormatter.formatCompact(total),
                    style: Theme.of(context).textTheme.titleMedium
                        ?.merge(AppTheme.tabularNumberStyle)
                        .copyWith(fontWeight: FontWeight.w700),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        for (int i = 0; i < items.length; i++) ...[
          if (i > 0) const Divider(height: 1),
          _CategoryBreakdownRow(
            item: items[i],
            onTap: () => _openCategoryDrillDown(context, ref, items[i]),
          ),
        ],
      ],
    );
  }

  Future<void> _openCategoryDrillDown(
    BuildContext context,
    WidgetRef ref,
    CategoryBreakdownItem category,
  ) async {
    await showModalBottomSheet<void>(
      context: context,
      useRootNavigator: true,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (sheetContext) {
        return _CategoryTransactionsSheet(
          category: category,
          period: period,
          type: type,
        );
      },
    );
  }
}

class _CategoryBreakdownRow extends StatelessWidget {
  const _CategoryBreakdownRow({required this.item, required this.onTap});

  final CategoryBreakdownItem item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = IconColorMapper.colorFromHex(item.colorHex);
    final fin = context.financeColors;

    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
        child: Row(
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                IconColorMapper.iconFromName(item.iconName),
                size: 18,
                color: color,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.categoryName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  Text(
                    '${item.transactionCount} transaksi • ${item.percentage.toStringAsFixed(1)}%',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: fin.mutedText,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Text(
              CurrencyFormatter.format(item.totalAmount),
              style: Theme.of(context).textTheme.bodyMedium
                  ?.merge(AppTheme.tabularNumberStyle)
                  .copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(width: 4),
            Icon(Icons.chevron_right_rounded, size: 18, color: fin.mutedText),
          ],
        ),
      ),
    );
  }
}

class _CategoryTransactionsSheet extends ConsumerWidget {
  const _CategoryTransactionsSheet({
    required this.category,
    required this.period,
    required this.type,
  });

  final CategoryBreakdownItem category;
  final MonthPeriod period;
  final CategoryType type;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final txAsync = ref.watch(monthlyTransactionsProvider);
    final targetTxType = type == CategoryType.income
        ? TransactionType.income
        : TransactionType.expense;

    return DraggableScrollableSheet(
      initialChildSize: 0.65,
      minChildSize: 0.4,
      maxChildSize: 0.9,
      expand: false,
      builder: (context, scrollController) {
        return Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          category.categoryName,
                          style: Theme.of(context).textTheme.titleLarge
                              ?.copyWith(fontWeight: FontWeight.w600),
                        ),
                        Text(
                          '${period.label} • ${CurrencyFormatter.format(category.totalAmount)}',
                          style: Theme.of(context).textTheme.bodySmall
                              ?.copyWith(
                                color: context.financeColors.mutedText,
                              ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    tooltip: 'Tutup',
                    icon: const Icon(Icons.close_rounded),
                    constraints: const BoxConstraints(
                      minWidth: 48,
                      minHeight: 48,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Expanded(
                child: txAsync.when(
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (error, _) => StateErrorCard(
                    message: error.toString(),
                    onRetry: () => ref.invalidate(monthlyTransactionsProvider),
                  ),
                  data: (items) {
                    final matches = items
                        .where(
                          (item) =>
                              item.type == targetTxType &&
                              item.categoryId == category.categoryId,
                        )
                        .toList();

                    if (matches.isEmpty) {
                      return const Center(
                        child: Text('Tidak ada transaksi pada kategori ini.'),
                      );
                    }

                    return ListView.separated(
                      controller: scrollController,
                      itemCount: matches.length,
                      separatorBuilder: (_, _) => const Divider(height: 1),
                      itemBuilder: (context, index) {
                        final item = matches[index];
                        return ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 4,
                            vertical: 4,
                          ),
                          title: Text(
                            item.note?.trim().isNotEmpty == true
                                ? item.note!.trim()
                                : item.walletName ?? 'Dompet',
                          ),
                          subtitle: Text(
                            '${DateFormatter.shortDate(item.transactionDate)} • ${item.walletName ?? 'Dompet'}',
                          ),
                          trailing: Text(
                            CurrencyFormatter.format(item.amount),
                            style: Theme.of(context).textTheme.bodyMedium
                                ?.merge(AppTheme.tabularNumberStyle)
                                .copyWith(fontWeight: FontWeight.w700),
                          ),
                          onTap: () {
                            Navigator.of(context).pop();
                            showTransactionForm(context, existing: item);
                          },
                        );
                      },
                    );
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
