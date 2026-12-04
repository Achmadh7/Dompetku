import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/theme/app_theme.dart';
import '../../../core/data/app_providers.dart';
import '../../../core/data/dompetku_repositories.dart';
import '../../../core/network/connectivity_provider.dart';
import '../../../core/utils/currency_formatter.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/utils/icon_color_mapper.dart';
import '../../settings/domain/category.dart';
import '../../wallets/domain/wallet.dart';
import '../domain/transaction_item.dart';

Future<bool?> showTransactionForm(
  BuildContext context, {
  TransactionItem? existing,
  TransactionType? initialType,
}) {
  final isWide = MediaQuery.sizeOf(context).width >= 600;
  if (isWide) {
    return showDialog<bool>(
      context: context,
      builder: (dialogContext) => Dialog(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520, maxHeight: 720),
          child: TransactionFormSheet(
            existing: existing,
            initialType: initialType,
            isDialog: true,
          ),
        ),
      ),
    );
  }

  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (sheetContext) => TransactionFormSheet(
      existing: existing,
      initialType: initialType,
      isDialog: false,
    ),
  );
}

class TransactionFormSheet extends ConsumerStatefulWidget {
  const TransactionFormSheet({
    super.key,
    this.existing,
    this.initialType,
    this.isDialog = false,
  });

  final TransactionItem? existing;
  final TransactionType? initialType;
  final bool isDialog;

  @override
  ConsumerState<TransactionFormSheet> createState() =>
      _TransactionFormSheetState();
}

class _TransactionFormSheetState extends ConsumerState<TransactionFormSheet> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _amountController;
  late final TextEditingController _noteController;

  late TransactionType _type;
  late DateTime _selectedDate;
  String? _selectedWalletId;
  String? _selectedDestinationWalletId;
  String? _selectedCategoryId;
  bool _isSubmitting = false;
  String? _submitError;

  bool get _isEditing => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final existing = widget.existing;
    _type = existing?.type ?? widget.initialType ?? TransactionType.expense;
    _selectedDate = existing?.transactionDate.toLocal() ?? DateTime.now();
    _selectedWalletId = existing?.walletId;
    _selectedDestinationWalletId = existing?.destinationWalletId;
    _selectedCategoryId = existing?.categoryId;

    final initialAmount = existing != null
        ? CurrencyFormatter.format(existing.amount, withPrefix: false)
        : '';
    _amountController = TextEditingController(text: initialAmount);
    _noteController = TextEditingController(text: existing?.note ?? '');
  }

  @override
  void dispose() {
    _amountController.dispose();
    _noteController.dispose();
    super.dispose();
  }

  void _syncDefaults(List<Wallet> wallets, List<Category> categories) {
    if (wallets.isNotEmpty) {
      final hasSelectedWallet = wallets.any((w) => w.id == _selectedWalletId);
      if (!hasSelectedWallet) {
        _selectedWalletId = wallets.first.id;
      }

      if (_type == TransactionType.transfer && wallets.length >= 2) {
        final validDest =
            _selectedDestinationWalletId != null &&
            _selectedDestinationWalletId != _selectedWalletId &&
            wallets.any((w) => w.id == _selectedDestinationWalletId);
        if (!validDest) {
          _selectedDestinationWalletId = wallets
              .firstWhere((w) => w.id != _selectedWalletId)
              .id;
        }
      }
    }

    if (_type != TransactionType.transfer) {
      final targetCategoryType = _type == TransactionType.income
          ? CategoryType.income
          : CategoryType.expense;
      final filtered = categories
          .where((c) => c.type == targetCategoryType)
          .toList();
      if (filtered.isNotEmpty &&
          !filtered.any((c) => c.id == _selectedCategoryId)) {
        _selectedCategoryId = filtered.first.id;
      }
    }
  }

  Future<void> _pickDate() async {
    final pickedDate = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime(2000),
      lastDate: DateTime(2100),
    );
    if (pickedDate == null || !mounted) return;

    final pickedTime = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_selectedDate),
    );
    if (!mounted) return;

    setState(() {
      _selectedDate = DateTime(
        pickedDate.year,
        pickedDate.month,
        pickedDate.day,
        pickedTime?.hour ?? _selectedDate.hour,
        pickedTime?.minute ?? _selectedDate.minute,
      );
    });
  }

  Future<void> _submit(List<Wallet> wallets, List<Category> categories) async {
    if (!_formKey.currentState!.validate()) return;
    if (!ref.read(isOnlineProvider)) {
      setState(() {
        _submitError = 'Tidak dapat menyimpan saat koneksi internet terputus.';
      });
      return;
    }

    final amount = CurrencyFormatter.parseInput(_amountController.text);
    if (amount == null || amount <= 0) {
      setState(() => _submitError = 'Nominal harus lebih besar dari Rp 0.');
      return;
    }

    if (_selectedWalletId == null) {
      setState(() => _submitError = 'Pilih dompet terlebih dahulu.');
      return;
    }

    if (_type == TransactionType.transfer) {
      if (_selectedDestinationWalletId == null ||
          _selectedDestinationWalletId == _selectedWalletId) {
        setState(() {
          _submitError = 'Dompet tujuan harus berbeda dari dompet sumber.';
        });
        return;
      }
    } else if (_selectedCategoryId == null) {
      setState(() => _submitError = 'Pilih kategori transaksi.');
      return;
    }

    setState(() {
      _isSubmitting = true;
      _submitError = null;
    });

    final input = TransactionInput(
      walletId: _selectedWalletId!,
      destinationWalletId: _type == TransactionType.transfer
          ? _selectedDestinationWalletId
          : null,
      categoryId: _type == TransactionType.transfer ? null : _selectedCategoryId,
      type: _type,
      amount: amount,
      transactionDate: _selectedDate,
      note: _noteController.text,
    );

    try {
      final repo = ref.read(transactionRepositoryProvider);
      if (_isEditing) {
        await repo.updateTransaction(widget.existing!.id, input);
      } else {
        await repo.createTransaction(input);
      }

      invalidateAllFromWidget(ref);
      if (!mounted) return;
      Navigator.of(context).pop(true);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              _isEditing
                  ? 'Transaksi diperbarui.'
                  : 'Transaksi berhasil dicatat.',
            ),
          ),
        );
    } on DompetkuException catch (error) {
      if (mounted) {
        setState(() => _submitError = error.message);
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _submitError = 'Gagal menyimpan transaksi. Silakan coba lagi.';
        });
      }
    } finally {
      if (mounted) {
        setState(() => _isSubmitting = false);
      }
    }
  }

  Future<void> _confirmAndDelete() async {
    final existing = widget.existing;
    if (existing == null) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Hapus transaksi?'),
        content: Text(
          'Transaksi ${existing.displayTitle} sebesar ${CurrencyFormatter.format(existing.amount)} akan dihapus dan saldo dompet dikembalikan otomatis.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
              foregroundColor: Theme.of(context).colorScheme.onError,
            ),
            child: const Text('Hapus'),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    if (!ref.read(isOnlineProvider)) {
      setState(() {
        _submitError = 'Tidak dapat menghapus saat koneksi internet terputus.';
      });
      return;
    }

    setState(() {
      _isSubmitting = true;
      _submitError = null;
    });

    try {
      await ref.read(transactionRepositoryProvider).deleteTransaction(existing.id);
      invalidateAllFromWidget(ref);
      if (!mounted) return;
      Navigator.of(context).pop(true);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Transaksi dihapus.')),
      );
    } on DompetkuException catch (error) {
      if (mounted) {
        setState(() => _submitError = error.message);
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _submitError = 'Gagal menghapus transaksi. Silakan coba lagi.';
        });
      }
    } finally {
      if (mounted) {
        setState(() => _isSubmitting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final walletsAsync = ref.watch(activeWalletsProvider);
    final categoriesAsync = ref.watch(activeCategoriesProvider);
    final isOnline = ref.watch(isOnlineProvider);
    final scheme = Theme.of(context).colorScheme;
    final viewInsets = MediaQuery.viewInsetsOf(context);

    final wallets = walletsAsync.asData?.value ?? const <Wallet>[];
    final categories = categoriesAsync.asData?.value ?? const <Category>[];
    if (wallets.isNotEmpty || categories.isNotEmpty) {
      _syncDefaults(wallets, categories);
    }

    final targetCategoryType = _type == TransactionType.income
        ? CategoryType.income
        : CategoryType.expense;
    final visibleCategories = categories
        .where((c) => c.type == targetCategoryType)
        .toList();

    final needsTwoWallets =
        _type == TransactionType.transfer && wallets.length < 2;
    final isLoadingDeps = walletsAsync.isLoading || categoriesAsync.isLoading;

    return Padding(
      padding: EdgeInsets.only(bottom: widget.isDialog ? 0 : viewInsets.bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      _isEditing ? 'Ubah Transaksi' : 'Catat Transaksi',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  if (_isEditing)
                    IconButton(
                      onPressed: _isSubmitting ? null : _confirmAndDelete,
                      tooltip: 'Hapus transaksi',
                      icon: Icon(
                        Icons.delete_outline_rounded,
                        color: scheme.error,
                      ),
                      constraints: const BoxConstraints(
                        minWidth: 48,
                        minHeight: 48,
                      ),
                    ),
                  IconButton(
                    onPressed: _isSubmitting
                        ? null
                        : () => Navigator.of(context).pop(false),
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
              SegmentedButton<TransactionType>(
                segments: const [
                  ButtonSegment(
                    value: TransactionType.expense,
                    label: Text('Pengeluaran'),
                    icon: Icon(Icons.arrow_upward_rounded, size: 18),
                  ),
                  ButtonSegment(
                    value: TransactionType.income,
                    label: Text('Pemasukan'),
                    icon: Icon(Icons.arrow_downward_rounded, size: 18),
                  ),
                  ButtonSegment(
                    value: TransactionType.transfer,
                    label: Text('Transfer'),
                    icon: Icon(Icons.swap_horiz_rounded, size: 18),
                  ),
                ],
                selected: {_type},
                onSelectionChanged: _isSubmitting
                    ? null
                    : (selection) {
                        setState(() {
                          _type = selection.first;
                          _submitError = null;
                          _syncDefaults(wallets, categories);
                        });
                      },
              ),
              const SizedBox(height: 16),
              if (isLoadingDeps)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 24),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (walletsAsync.hasError || categoriesAsync.hasError)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    'Gagal memuat dompet atau kategori. Tutup lalu coba lagi.',
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: scheme.error,
                    ),
                  ),
                )
              else ...[
                TextFormField(
                  controller: _amountController,
                  enabled: !_isSubmitting,
                  autofocus: !_isEditing,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: false,
                  ),
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    RupiahInputFormatter(),
                  ],
                  style: Theme.of(context).textTheme.headlineSmall?.merge(
                    AppTheme.tabularNumberStyle,
                  ),
                  decoration: const InputDecoration(
                    labelText: 'Nominal (Rupiah)',
                    prefixText: 'Rp ',
                    hintText: '50.000',
                  ),
                  validator: (value) {
                    final parsed = CurrencyFormatter.parseInput(value ?? '');
                    if (parsed == null || parsed <= 0) {
                      return 'Masukkan nominal lebih dari 0';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: wallets.any((w) => w.id == _selectedWalletId)
                      ? _selectedWalletId
                      : null,
                  decoration: InputDecoration(
                    labelText: _type == TransactionType.transfer
                        ? 'Dompet sumber'
                        : 'Dompet',
                  ),
                  items: wallets
                      .map(
                        (wallet) => DropdownMenuItem(
                          value: wallet.id,
                          child: Text(
                            '${wallet.name} (${CurrencyFormatter.format(wallet.currentBalance)})',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: _isSubmitting
                      ? null
                      : (value) {
                          setState(() {
                            _selectedWalletId = value;
                            if (_type == TransactionType.transfer &&
                                _selectedDestinationWalletId == value &&
                                wallets.length >= 2) {
                              _selectedDestinationWalletId = wallets
                                  .firstWhere((w) => w.id != value)
                                  .id;
                            }
                          });
                        },
                ),
                if (_type == TransactionType.transfer) ...[
                  const SizedBox(height: 14),
                  if (needsTwoWallets)
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: scheme.secondaryContainer,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        'Transfer membutuhkan minimal 2 dompet aktif. Tambahkan dompet lain di menu Dompet.',
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: scheme.onSecondaryContainer,
                        ),
                      ),
                    )
                  else
                    DropdownButtonFormField<String>(
                      isExpanded: true,
                      initialValue:
                          wallets.any(
                            (w) =>
                                w.id == _selectedDestinationWalletId &&
                                w.id != _selectedWalletId,
                          )
                          ? _selectedDestinationWalletId
                          : null,
                      decoration: const InputDecoration(
                        labelText: 'Dompet tujuan',
                      ),
                      items: wallets
                          .where((w) => w.id != _selectedWalletId)
                          .map(
                            (wallet) => DropdownMenuItem(
                              value: wallet.id,
                              child: Text(
                                '${wallet.name} (${CurrencyFormatter.format(wallet.currentBalance)})',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          )
                          .toList(),
                      onChanged: _isSubmitting
                          ? null
                          : (value) => setState(
                              () => _selectedDestinationWalletId = value,
                            ),
                    ),
                ] else ...[
                  const SizedBox(height: 16),
                  Text(
                    'Kategori',
                    style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (visibleCategories.isEmpty)
                    Text(
                      'Belum ada kategori aktif untuk tipe ini. Tambahkan di menu Pengaturan.',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: scheme.error,
                      ),
                    )
                  else
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: visibleCategories.map((category) {
                        final isSelected = category.id == _selectedCategoryId;
                        final catColor = IconColorMapper.colorFromHex(
                          category.colorHex,
                        );
                        return ChoiceChip(
                          selected: isSelected,
                          avatar: Icon(
                            IconColorMapper.iconFromName(category.iconName),
                            size: 18,
                            color: isSelected
                                ? scheme.onPrimaryContainer
                                : catColor,
                          ),
                          label: Text(category.name),
                          onSelected: _isSubmitting
                              ? null
                              : (_) => setState(
                                  () => _selectedCategoryId = category.id,
                                ),
                        );
                      }).toList(),
                    ),
                ],
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  onPressed: _isSubmitting ? null : _pickDate,
                  icon: const Icon(Icons.calendar_today_outlined, size: 18),
                  label: Text(
                    '${DateFormatter.shortDate(_selectedDate)}, ${DateFormatter.time(_selectedDate)}',
                  ),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _noteController,
                  enabled: !_isSubmitting,
                  maxLength: 500,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: 'Catatan (opsional)',
                    hintText: 'Contoh: Makan siang bersama tim',
                    counterText: '',
                  ),
                ),
                if (_submitError != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    _submitError!,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: scheme.error,
                    ),
                  ),
                ],
                if (!isOnline) ...[
                  const SizedBox(height: 12),
                  Text(
                    'Anda sedang offline. Hubungkan internet untuk menyimpan transaksi.',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: scheme.error,
                    ),
                  ),
                ],
                const SizedBox(height: 18),
                FilledButton(
                  onPressed:
                      (_isSubmitting || !isOnline || needsTwoWallets)
                      ? null
                      : () => _submit(wallets, categories),
                  child: _isSubmitting
                      ? SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2.2,
                            color: scheme.onPrimary,
                          ),
                        )
                      : Text(
                          _isEditing ? 'Simpan perubahan' : 'Simpan transaksi',
                        ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
