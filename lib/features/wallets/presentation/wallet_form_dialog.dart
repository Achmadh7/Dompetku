import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/theme/app_theme.dart';
import '../../../core/data/app_providers.dart';
import '../../../core/data/dompetku_repositories.dart';
import '../../../core/network/connectivity_provider.dart';
import '../../../core/utils/currency_formatter.dart';
import '../../../core/utils/icon_color_mapper.dart';
import '../domain/wallet.dart';

Future<bool?> showWalletFormDialog(BuildContext context, {Wallet? existing}) {
  return showDialog<bool>(
    context: context,
    builder: (_) => Dialog(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 480),
        child: WalletFormDialog(existing: existing),
      ),
    ),
  );
}

class WalletFormDialog extends ConsumerStatefulWidget {
  const WalletFormDialog({super.key, this.existing});

  final Wallet? existing;

  @override
  ConsumerState<WalletFormDialog> createState() => _WalletFormDialogState();
}

class _WalletFormDialogState extends ConsumerState<WalletFormDialog> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late final TextEditingController _balanceController;

  late WalletType _type;
  late String _iconName;
  late String _colorHex;
  bool _isSubmitting = false;
  String? _error;

  bool get _isEditing => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final existing = widget.existing;
    _type = existing?.type ?? WalletType.bank;
    _iconName = existing?.iconName ?? 'account_balance';
    _colorHex = existing?.colorHex ?? IconColorMapper.colorHexPalette.first;

    _nameController = TextEditingController(text: existing?.name ?? '');
    final initialBal = existing?.initialBalance ?? 0;
    _balanceController = TextEditingController(
      text: initialBal == 0
          ? '0'
          : CurrencyFormatter.format(initialBal, withPrefix: false),
    );
  }

  @override
  void dispose() {
    _nameController.dispose();
    _balanceController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (!ref.read(isOnlineProvider)) {
      setState(() => _error = 'Sambungkan internet untuk menyimpan dompet.');
      return;
    }

    final initialBalance =
        CurrencyFormatter.parseInput(_balanceController.text) ?? 0;

    setState(() {
      _isSubmitting = true;
      _error = null;
    });

    final input = WalletInput(
      name: _nameController.text.trim(),
      type: _type,
      initialBalance: initialBalance,
      colorHex: _colorHex,
      iconName: _iconName,
    );

    try {
      final repo = ref.read(walletRepositoryProvider);
      if (_isEditing) {
        await repo.updateWallet(widget.existing!.id, input);
      } else {
        await repo.createWallet(input);
      }

      invalidateAllFromWidget(ref);
      if (!mounted) return;
      Navigator.of(context).pop(true);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            _isEditing ? 'Dompet diperbarui.' : 'Dompet berhasil ditambahkan.',
          ),
        ),
      );
    } on DompetkuException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Gagal menyimpan dompet. Silakan coba lagi.');
      }
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final isOnline = ref.watch(isOnlineProvider);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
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
                    _isEditing ? 'Ubah Dompet' : 'Tambah Dompet',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                IconButton(
                  onPressed: _isSubmitting
                      ? null
                      : () => Navigator.of(context).pop(false),
                  tooltip: 'Tutup',
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _nameController,
              enabled: !_isSubmitting,
              maxLength: 60,
              decoration: const InputDecoration(
                labelText: 'Nama dompet',
                hintText: 'Contoh: BCA Utama, GoPay, Tunai',
                counterText: '',
              ),
              validator: (value) {
                final trimmed = value?.trim() ?? '';
                if (trimmed.isEmpty) return 'Nama dompet wajib diisi';
                return null;
              },
            ),
            const SizedBox(height: 14),
            DropdownButtonFormField<WalletType>(
              isExpanded: true,
              initialValue: _type,
              decoration: const InputDecoration(labelText: 'Tipe sumber dana'),
              items: WalletType.values
                  .map(
                    (type) => DropdownMenuItem(
                      value: type,
                      child: Text(type.label),
                    ),
                  )
                  .toList(),
              onChanged: _isSubmitting
                  ? null
                  : (value) {
                      if (value != null) setState(() => _type = value);
                    },
            ),
            const SizedBox(height: 14),
            TextFormField(
              controller: _balanceController,
              enabled: !_isSubmitting,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: false,
              ),
              inputFormatters: [
                FilteringTextInputFormatter.digitsOnly,
                RupiahInputFormatter(),
              ],
              style: AppTheme.tabularNumberStyle,
              decoration: const InputDecoration(
                labelText: 'Saldo awal',
                prefixText: 'Rp ',
                helperText: 'Mengubah saldo awal otomatis menyesuaikan saldo terkini.',
              ),
            ),
            const SizedBox(height: 16),
            Text(
              'Ikon',
              style: Theme.of(context).textTheme.labelLarge?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: IconColorMapper.walletIcons.map((option) {
                final selected = _iconName == option.name;
                return ChoiceChip(
                  selected: selected,
                  avatar: Icon(option.icon, size: 18),
                  label: Text(option.label),
                  onSelected: _isSubmitting
                      ? null
                      : (_) => setState(() => _iconName = option.name),
                );
              }).toList(),
            ),
            const SizedBox(height: 16),
            Text(
              'Warna penanda',
              style: Theme.of(context).textTheme.labelLarge?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: IconColorMapper.colorHexPalette.map((hex) {
                final color = IconColorMapper.colorFromHex(hex);
                final selected = _colorHex.toUpperCase() == hex.toUpperCase();
                return InkWell(
                  onTap: _isSubmitting
                      ? null
                      : () => setState(() => _colorHex = hex),
                  borderRadius: BorderRadius.circular(12),
                  child: Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: color,
                      borderRadius: BorderRadius.circular(12),
                      border: selected
                          ? Border.all(color: scheme.onSurface, width: 3)
                          : null,
                    ),
                    child: selected
                        ? const Icon(
                            Icons.check_rounded,
                            color: Colors.white,
                            size: 20,
                          )
                        : null,
                  ),
                );
              }).toList(),
            ),
            if (_error != null) ...[
              const SizedBox(height: 14),
              Text(
                _error!,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: scheme.error,
                ),
              ),
            ],
            const SizedBox(height: 20),
            FilledButton(
              onPressed: (_isSubmitting || !isOnline) ? null : _submit,
              child: _isSubmitting
                  ? SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: scheme.onPrimary,
                      ),
                    )
                  : Text(_isEditing ? 'Simpan perubahan' : 'Buat dompet'),
            ),
          ],
        ),
      ),
    );
  }
}
