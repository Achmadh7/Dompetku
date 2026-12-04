import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/theme/app_theme.dart';
import '../../../core/data/app_providers.dart';
import '../../../core/data/dompetku_repositories.dart';
import '../../../core/network/connectivity_provider.dart';
import '../../../core/utils/currency_formatter.dart';
import '../../../core/utils/icon_color_mapper.dart';
import '../../../core/widgets/state_views.dart';
import '../../transactions/domain/transaction_item.dart';
import '../../transactions/presentation/transaction_form_sheet.dart';
import '../domain/wallet.dart';
import 'wallet_form_dialog.dart';

class WalletsScreen extends ConsumerWidget {
  const WalletsScreen({super.key});

  Future<void> _toggleArchive(
    BuildContext context,
    WidgetRef ref,
    Wallet wallet,
  ) async {
    if (!ref.read(isOnlineProvider)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Sambungkan internet untuk mengubah status dompet.'),
        ),
      );
      return;
    }

    final targetArchived = !wallet.isArchived;
    if (targetArchived) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Arsipkan dompet?'),
          content: Text(
            'Dompet "${wallet.name}" akan disembunyikan dari pencatatan baru, namun riwayat transaksi lamanya tetap tersimpan.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Batal'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('Arsipkan'),
            ),
          ],
        ),
      );
      if (confirmed != true) return;
    }

    try {
      await ref
          .read(walletRepositoryProvider)
          .setWalletArchived(wallet.id, targetArchived);
      invalidateAllFromWidget(ref);
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            targetArchived
                ? 'Dompet diarsipkan.'
                : 'Dompet diaktifkan kembali.',
          ),
        ),
      );
    } on DompetkuException catch (error) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final walletsAsync = ref.watch(walletsProvider);
    final includeArchived = ref.watch(includeArchivedWalletsProvider);
    final width = MediaQuery.sizeOf(context).width;
    final fin = context.financeColors;

    return RefreshIndicator(
      onRefresh: () async => invalidateAllFromWidget(ref),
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
            child: walletsAsync.when(
              loading: () => const StateLoadingCard(
                message: 'Memuat daftar dompet...',
                height: 180,
              ),
              error: (error, _) => StateErrorCard(
                message: error.toString(),
                onRetry: () => ref.invalidate(walletsProvider),
              ),
              data: (wallets) {
                final activeWallets = wallets
                    .where((w) => !w.isArchived)
                    .toList();
                final totalBalance = activeWallets.fold<double>(
                  0,
                  (sum, w) => sum + w.currentBalance,
                );

                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(20),
                        child: Wrap(
                          spacing: 16,
                          runSpacing: 16,
                          alignment: WrapAlignment.spaceBetween,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Total Saldo Dompet Aktif',
                                  style: Theme.of(context).textTheme.labelLarge
                                      ?.copyWith(color: fin.mutedText),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  CurrencyFormatter.format(totalBalance),
                                  style: Theme.of(context)
                                      .textTheme
                                      .headlineSmall
                                      ?.merge(AppTheme.tabularNumberStyle)
                                      .copyWith(fontWeight: FontWeight.w700),
                                ),
                              ],
                            ),
                            Wrap(
                              spacing: 10,
                              runSpacing: 10,
                              children: [
                                OutlinedButton.icon(
                                  onPressed: activeWallets.length >= 2
                                      ? () => showTransactionForm(
                                          context,
                                          initialType: TransactionType.transfer,
                                        )
                                      : null,
                                  icon: const Icon(
                                    Icons.swap_horiz_rounded,
                                    size: 18,
                                  ),
                                  label: const Text('Transfer antar dompet'),
                                ),
                                FilledButton.icon(
                                  onPressed: () =>
                                      showWalletFormDialog(context),
                                  icon: const Icon(Icons.add_rounded, size: 18),
                                  label: const Text('Tambah dompet'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Align(
                      alignment: Alignment.centerRight,
                      child: FilterChip(
                        selected: includeArchived,
                        label: const Text('Tampilkan dompet terarsip'),
                        onSelected: (_) => ref
                            .read(includeArchivedWalletsProvider.notifier)
                            .toggle(),
                      ),
                    ),
                    const SizedBox(height: 12),
                    if (wallets.isEmpty)
                      StateEmptyCard(
                        icon: Icons.account_balance_wallet_outlined,
                        title: 'Belum ada dompet',
                        description: 'Tambahkan sumber dana pertama Anda seperti Tunai, rekening bank, atau e-wallet.',
                        actionLabel: 'Tambah dompet pertama',
                        onAction: () => showWalletFormDialog(context),
                      )
                    else
                      LayoutBuilder(
                        builder: (context, constraints) {
                          final colCount = constraints.maxWidth >= 960
                              ? 3
                              : (constraints.maxWidth >= 600 ? 2 : 1);
                          const spacing = 14.0;
                          final itemWidth =
                              (constraints.maxWidth -
                                  spacing * (colCount - 1)) /
                              colCount;

                          return Wrap(
                            spacing: spacing,
                            runSpacing: spacing,
                            children: wallets.map((wallet) {
                              return SizedBox(
                                width: itemWidth,
                                child: _WalletCard(
                                  wallet: wallet,
                                  onEdit: () => showWalletFormDialog(
                                    context,
                                    existing: wallet,
                                  ),
                                  onToggleArchive: () =>
                                      _toggleArchive(context, ref, wallet),
                                ),
                              );
                            }).toList(),
                          );
                        },
                      ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _WalletCard extends StatelessWidget {
  const _WalletCard({
    required this.wallet,
    required this.onEdit,
    required this.onToggleArchive,
  });

  final Wallet wallet;
  final VoidCallback onEdit;
  final VoidCallback onToggleArchive;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final fin = context.financeColors;
    final accent = IconColorMapper.colorFromHex(wallet.colorHex);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    IconColorMapper.iconFromName(wallet.iconName),
                    color: accent,
                    size: 22,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        wallet.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w600),
                      ),
                      Text(
                        wallet.isArchived
                            ? '${wallet.type.label} • Diarsipkan'
                            : wallet.type.label,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: fin.mutedText,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Text(
              CurrencyFormatter.format(wallet.currentBalance),
              style: Theme.of(context).textTheme.titleLarge
                  ?.merge(AppTheme.tabularNumberStyle)
                  .copyWith(
                    fontWeight: FontWeight.w700,
                    color: wallet.currentBalance < 0
                        ? fin.expense
                        : scheme.onSurface,
                  ),
            ),
            const SizedBox(height: 4),
            Text(
              'Saldo awal: ${CurrencyFormatter.format(wallet.initialBalance)}',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: fin.mutedText,
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                TextButton.icon(
                  onPressed: onEdit,
                  icon: const Icon(Icons.edit_outlined, size: 17),
                  label: const Text('Ubah'),
                ),
                const SizedBox(width: 6),
                TextButton.icon(
                  onPressed: onToggleArchive,
                  icon: Icon(
                    wallet.isArchived
                        ? Icons.unarchive_outlined
                        : Icons.archive_outlined,
                    size: 17,
                  ),
                  label: Text(wallet.isArchived ? 'Aktifkan' : 'Arsipkan'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
