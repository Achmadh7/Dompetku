import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/theme/app_theme.dart';
import '../../../core/data/app_providers.dart';
import '../../../core/utils/currency_formatter.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/utils/icon_color_mapper.dart';
import '../../../core/widgets/month_selector_bar.dart';
import '../../../core/widgets/state_views.dart';
import '../../analytics/domain/monthly_analytics.dart';
import '../../transactions/domain/transaction_item.dart';
import '../../transactions/presentation/transaction_form_sheet.dart';
import '../../wallets/domain/wallet.dart';

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  final TextEditingController _searchController = TextEditingController();
  TransactionType? _typeFilter;
  String? _walletFilter;
  String _searchQuery = '';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _resetFilters() {
    _searchController.clear();
    setState(() {
      _typeFilter = null;
      _walletFilter = null;
      _searchQuery = '';
    });
  }

  List<TransactionItem> _applyFilters(List<TransactionItem> items) {
    final query = _searchQuery.trim().toLowerCase();
    return items.where((item) {
      if (_typeFilter != null && item.type != _typeFilter) return false;
      if (_walletFilter != null &&
          item.walletId != _walletFilter &&
          item.destinationWalletId != _walletFilter) {
        return false;
      }
      if (query.isNotEmpty) {
        final haystack = [
          item.displayTitle,
          item.note ?? '',
          item.walletName ?? '',
          item.destinationWalletName ?? '',
        ].join(' ').toLowerCase();
        if (!haystack.contains(query)) return false;
      }
      return true;
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final summaryAsync = ref.watch(monthlySummaryProvider);
    final walletsAsync = ref.watch(activeWalletsProvider);
    final txAsync = ref.watch(monthlyTransactionsProvider);
    final period = ref.watch(selectedMonthProvider);

    final width = MediaQuery.sizeOf(context).width;
    final isDesktop = width >= 1024;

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
            child: isDesktop
                ? Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      SizedBox(
                        width: 400,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            const MonthSelectorBar(),
                            const SizedBox(height: 16),
                            _buildSummarySection(summaryAsync, period),
                            const SizedBox(height: 16),
                            _buildWalletsSection(walletsAsync),
                          ],
                        ),
                      ),
                      const SizedBox(width: 24),
                      Expanded(
                        child: _buildTransactionsSection(
                          txAsync,
                          walletsAsync.asData?.value ?? const [],
                          period,
                        ),
                      ),
                    ],
                  )
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const MonthSelectorBar(),
                      const SizedBox(height: 16),
                      _buildSummarySection(summaryAsync, period),
                      const SizedBox(height: 16),
                      _buildWalletsSection(walletsAsync),
                      const SizedBox(height: 20),
                      _buildTransactionsSection(
                        txAsync,
                        walletsAsync.asData?.value ?? const [],
                        period,
                      ),
                    ],
                  ),
          ),
        ),
      ),
    );
  }

  Widget _buildSummarySection(
    AsyncValue<MonthlySummary> summaryAsync,
    MonthPeriod period,
  ) {
    return summaryAsync.when(
      loading: () => const StateLoadingCard(
        message: 'Memuat ringkasan arus kas bulan ini...',
        height: 184,
      ),
      error: (error, _) => StateErrorCard(
        message: error.toString(),
        onRetry: () => ref.invalidate(monthlySummaryProvider),
      ),
      data: (summary) => _MonthlySummaryCard(summary: summary, period: period),
    );
  }

  Widget _buildWalletsSection(AsyncValue<List<Wallet>> walletsAsync) {
    final scheme = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'Dompet Aktif',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            TextButton(
              onPressed: () => context.go('/dompet'),
              child: const Text('Kelola dompet'),
            ),
          ],
        ),
        const SizedBox(height: 8),
        walletsAsync.when(
          loading: () => const StateLoadingCard(
            message: 'Memuat daftar dompet...',
            height: 92,
          ),
          error: (error, _) => StateErrorCard(
            message: error.toString(),
            onRetry: () => ref.invalidate(activeWalletsProvider),
          ),
          data: (wallets) {
            if (wallets.isEmpty) {
              return StateEmptyCard(
                icon: Icons.account_balance_wallet_outlined,
                title: 'Belum ada dompet aktif',
                description: 'Tambahkan sumber dana seperti Tunai, BCA, atau GoPay.',
                actionLabel: 'Buka menu Dompet',
                onAction: () => context.go('/dompet'),
              );
            }
            return SizedBox(
              height: 92,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: wallets.length,
                separatorBuilder: (_, _) => const SizedBox(width: 12),
                itemBuilder: (context, index) {
                  final wallet = wallets[index];
                  final color = IconColorMapper.colorFromHex(wallet.colorHex);
                  return SizedBox(
                    width: 176,
                    child: Card(
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: () => context.go('/dompet'),
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Row(
                                children: [
                                  Icon(
                                    IconColorMapper.iconFromName(
                                      wallet.iconName,
                                    ),
                                    size: 18,
                                    color: color,
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      wallet.name,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: Theme.of(context)
                                          .textTheme
                                          .labelLarge
                                          ?.copyWith(
                                            fontWeight: FontWeight.w600,
                                          ),
                                    ),
                                  ),
                                ],
                              ),
                              Text(
                                CurrencyFormatter.format(wallet.currentBalance),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context)
                                    .textTheme
                                    .titleSmall
                                    ?.merge(AppTheme.tabularNumberStyle)
                                    .copyWith(
                                      fontWeight: FontWeight.w700,
                                      color: scheme.onSurface,
                                    ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  );
                },
              ),
            );
          },
        ),
      ],
    );
  }

  Widget _buildTransactionsSection(
    AsyncValue<List<TransactionItem>> txAsync,
    List<Wallet> wallets,
    MonthPeriod period,
  ) {
    final hasActiveFilters =
        _typeFilter != null ||
        _walletFilter != null ||
        _searchQuery.trim().isNotEmpty;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Riwayat Transaksi',
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _searchController,
          decoration: InputDecoration(
            hintText: 'Cari catatan, kategori, atau dompet',
            prefixIcon: const Icon(Icons.search_rounded),
            suffixIcon: _searchQuery.isNotEmpty
                ? IconButton(
                    onPressed: () {
                      _searchController.clear();
                      setState(() => _searchQuery = '');
                    },
                    tooltip: 'Hapus pencarian',
                    icon: const Icon(Icons.close_rounded),
                  )
                : null,
          ),
          onChanged: (value) => setState(() => _searchQuery = value),
        ),
        const SizedBox(height: 10),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              FilterChip(
                selected: _typeFilter == null,
                label: const Text('Semua'),
                onSelected: (_) => setState(() => _typeFilter = null),
              ),
              const SizedBox(width: 8),
              FilterChip(
                selected: _typeFilter == TransactionType.expense,
                label: const Text('Pengeluaran'),
                onSelected: (_) => setState(
                  () => _typeFilter = _typeFilter == TransactionType.expense
                      ? null
                      : TransactionType.expense,
                ),
              ),
              const SizedBox(width: 8),
              FilterChip(
                selected: _typeFilter == TransactionType.income,
                label: const Text('Pemasukan'),
                onSelected: (_) => setState(
                  () => _typeFilter = _typeFilter == TransactionType.income
                      ? null
                      : TransactionType.income,
                ),
              ),
              const SizedBox(width: 8),
              FilterChip(
                selected: _typeFilter == TransactionType.transfer,
                label: const Text('Transfer'),
                onSelected: (_) => setState(
                  () => _typeFilter = _typeFilter == TransactionType.transfer
                      ? null
                      : TransactionType.transfer,
                ),
              ),
              if (wallets.length > 1) ...[
                const SizedBox(width: 8),
                DropdownButtonHideUnderline(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    decoration: BoxDecoration(
                      border: Border.all(
                        color: Theme.of(context).colorScheme.outlineVariant,
                      ),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: DropdownButton<String?>(
                      value: wallets.any((w) => w.id == _walletFilter)
                          ? _walletFilter
                          : null,
                      hint: const Text('Semua dompet'),
                      items: [
                        const DropdownMenuItem<String?>(
                          value: null,
                          child: Text('Semua dompet'),
                        ),
                        ...wallets.map(
                          (wallet) => DropdownMenuItem<String?>(
                            value: wallet.id,
                            child: Text(wallet.name),
                          ),
                        ),
                      ],
                      onChanged: (value) =>
                          setState(() => _walletFilter = value),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 14),
        txAsync.when(
          loading: () => const StateLoadingCard(
            message: 'Memuat transaksi bulan ini...',
            height: 160,
          ),
          error: (error, _) => StateErrorCard(
            message: error.toString(),
            onRetry: () => ref.invalidate(monthlyTransactionsProvider),
          ),
          data: (items) {
            if (items.isEmpty) {
              return StateEmptyCard(
                icon: Icons.receipt_long_outlined,
                title: 'Belum ada transaksi di ${period.label}',
                description: 'Catat pemasukan, pengeluaran, atau transfer antar dompet untuk melihat laporan bulan ini.',
                actionLabel: 'Catat transaksi pertama',
                onAction: () => showTransactionForm(context),
              );
            }

            final filtered = _applyFilters(items);
            if (filtered.isEmpty && hasActiveFilters) {
              return StateEmptyCard(
                icon: Icons.filter_list_off_rounded,
                title: 'Tidak ada transaksi yang cocok',
                description: 'Ubah kata kunci pencarian atau setel ulang filter yang aktif.',
                actionLabel: 'Reset filter',
                onAction: _resetFilters,
              );
            }

            return _GroupedTransactionList(
              items: filtered,
              onTapItem: (item) =>
                  showTransactionForm(context, existing: item),
            );
          },
        ),
      ],
    );
  }
}

class _MonthlySummaryCard extends StatelessWidget {
  const _MonthlySummaryCard({required this.summary, required this.period});

  final MonthlySummary summary;
  final MonthPeriod period;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final fin = context.financeColors;
    final net = summary.netCashflow;

    final String statusLabel;
    final IconData statusIcon;
    final Color badgeBg;
    final Color badgeFg;
    if (net > 0) {
      statusLabel = 'Surplus';
      statusIcon = Icons.trending_up_rounded;
      badgeBg = fin.incomeContainer;
      badgeFg = fin.onIncomeContainer;
    } else if (net < 0) {
      statusLabel = 'Defisit';
      statusIcon = Icons.trending_down_rounded;
      badgeBg = fin.expenseContainer;
      badgeFg = fin.onExpenseContainer;
    } else {
      statusLabel = 'Seimbang';
      statusIcon = Icons.remove_rounded;
      badgeBg = scheme.surfaceContainerHighest;
      badgeFg = scheme.onSurface;
    }

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Arus Kas Bersih (${period.shortLabel} ${period.year})',
                    style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      color: fin.mutedText,
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: badgeBg,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(statusIcon, size: 15, color: badgeFg),
                      const SizedBox(width: 4),
                      Text(
                        statusLabel,
                        style: Theme.of(context).textTheme.labelMedium?.copyWith(
                          color: badgeFg,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              CurrencyFormatter.format(net, showPlusSign: net > 0),
              style: Theme.of(context).textTheme.headlineMedium
                  ?.merge(AppTheme.tabularNumberStyle)
                  .copyWith(
                    fontWeight: FontWeight.w700,
                    color: net < 0 ? fin.expense : scheme.onSurface,
                  ),
            ),
            const SizedBox(height: 18),
            Row(
              children: [
                Expanded(
                  child: _MetricTile(
                    icon: Icons.arrow_downward_rounded,
                    label: 'Pemasukan',
                    value: CurrencyFormatter.format(summary.totalIncome),
                    accentColor: fin.income,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _MetricTile(
                    icon: Icons.arrow_upward_rounded,
                    label: 'Pengeluaran',
                    value: CurrencyFormatter.format(summary.totalExpense),
                    accentColor: fin.expense,
                  ),
                ),
              ],
            ),
            const Divider(height: 28),
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Total saldo semua dompet',
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: fin.mutedText,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Flexible(
                  child: Text(
                    CurrencyFormatter.format(summary.totalWalletBalance),
                    textAlign: TextAlign.end,
                    style: Theme.of(context).textTheme.titleMedium
                        ?.merge(AppTheme.tabularNumberStyle)
                        .copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _MetricTile extends StatelessWidget {
  const _MetricTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.accentColor,
  });

  final IconData icon;
  final String label;
  final String value;
  final Color accentColor;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 16, color: accentColor),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.labelMedium?.copyWith(
                    color: context.financeColors.mutedText,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: Theme.of(context).textTheme.titleSmall
                ?.merge(AppTheme.tabularNumberStyle)
                .copyWith(fontWeight: FontWeight.w700, color: accentColor),
          ),
        ],
      ),
    );
  }
}

class _GroupedTransactionList extends StatelessWidget {
  const _GroupedTransactionList({
    required this.items,
    required this.onTapItem,
  });

  final List<TransactionItem> items;
  final ValueChanged<TransactionItem> onTapItem;

  @override
  Widget build(BuildContext context) {
    final groups = <String, List<TransactionItem>>{};
    for (final item in items) {
      final header = DateFormatter.groupHeader(item.transactionDate);
      groups.putIfAbsent(header, () => []).add(item);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: groups.entries.map((entry) {
        return Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
                child: Text(
                  entry.key,
                  style: Theme.of(context).textTheme.labelLarge?.copyWith(
                    color: context.financeColors.mutedText,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Card(
                clipBehavior: Clip.antiAlias,
                child: Column(
                  children: [
                    for (int i = 0; i < entry.value.length; i++) ...[
                      if (i > 0) const Divider(height: 1),
                      _TransactionRow(
                        item: entry.value[i],
                        onTap: () => onTapItem(entry.value[i]),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        );
      }).toList(),
    );
  }
}

class _TransactionRow extends StatelessWidget {
  const _TransactionRow({required this.item, required this.onTap});

  final TransactionItem item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fin = context.financeColors;
    final scheme = Theme.of(context).colorScheme;

    final IconData icon;
    final Color iconColor;
    final Color amountColor;
    final String amountText;
    final String subtitle;

    if (item.type == TransactionType.transfer) {
      icon = Icons.swap_horiz_rounded;
      iconColor = fin.transfer;
      amountColor = fin.transfer;
      amountText = CurrencyFormatter.format(item.amount);
      subtitle = (item.note?.trim().isNotEmpty ?? false)
          ? 'Transfer • ${item.note!.trim()}'
          : 'Transfer antar dompet • ${DateFormatter.time(item.transactionDate)}';
    } else if (item.type == TransactionType.income) {
      icon = IconColorMapper.iconFromName(item.categoryIconName ?? 'work');
      iconColor = IconColorMapper.colorFromHex(
        item.categoryColorHex ?? '#059669',
        fallback: fin.income,
      );
      amountColor = fin.income;
      amountText = CurrencyFormatter.format(item.amount, showPlusSign: true);
      final walletLabel = item.walletName ?? 'Dompet';
      subtitle = (item.note?.trim().isNotEmpty ?? false)
          ? '$walletLabel • ${item.note!.trim()}'
          : '$walletLabel • ${DateFormatter.time(item.transactionDate)}';
    } else {
      icon = IconColorMapper.iconFromName(
        item.categoryIconName ?? 'receipt_long',
      );
      iconColor = IconColorMapper.colorFromHex(
        item.categoryColorHex ?? '#B91C1C',
        fallback: fin.expense,
      );
      amountColor = fin.expense;
      amountText = '-${CurrencyFormatter.format(item.amount)}';
      final walletLabel = item.walletName ?? 'Dompet';
      subtitle = (item.note?.trim().isNotEmpty ?? false)
          ? '$walletLabel • ${item.note!.trim()}'
          : '$walletLabel • ${DateFormatter.time(item.transactionDate)}';
    }

    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: iconColor.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, size: 20, color: iconColor),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.displayTitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 12),
            Text(
              amountText,
              style: Theme.of(context).textTheme.bodyLarge
                  ?.merge(AppTheme.tabularNumberStyle)
                  .copyWith(fontWeight: FontWeight.w600, color: amountColor),
            ),
          ],
        ),
      ),
    );
  }
}
