import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/theme/app_theme.dart';
import '../../../core/data/app_providers.dart';
import '../../../core/data/dompetku_repositories.dart';
import '../../../core/network/connectivity_provider.dart';
import '../../../core/utils/icon_color_mapper.dart';
import '../../../core/widgets/state_views.dart';
import '../domain/category.dart';

class CategoriesScreen extends ConsumerStatefulWidget {
  const CategoriesScreen({super.key, this.embedded = false});

  final bool embedded;

  @override
  ConsumerState<CategoriesScreen> createState() => _CategoriesScreenState();
}

class _CategoriesScreenState extends ConsumerState<CategoriesScreen> {
  CategoryType _activeTab = CategoryType.expense;

  Future<void> _openCategoryDialog({Category? existing}) async {
    await showDialog<bool>(
      context: context,
      builder: (_) => Dialog(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 460),
          child: _CategoryFormDialog(
            existing: existing,
            initialType: existing?.type ?? _activeTab,
          ),
        ),
      ),
    );
  }

  Future<void> _toggleArchive(Category category) async {
    if (!ref.read(isOnlineProvider)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Sambungkan internet untuk mengubah status kategori.'),
        ),
      );
      return;
    }

    try {
      await ref
          .read(categoryRepositoryProvider)
          .setCategoryArchived(category.id, !category.isArchived);
      invalidateAllFromWidget(ref);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            category.isArchived
                ? 'Kategori diaktifkan kembali.'
                : 'Kategori diarsipkan.',
          ),
        ),
      );
    } on DompetkuException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final categoriesAsync = ref.watch(categoriesProvider);
    final includeArchived = ref.watch(includeArchivedCategoriesProvider);
    final width = MediaQuery.sizeOf(context).width;

    final content = SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        width < 600 ? 16 : 24,
        16,
        width < 600 ? 16 : 24,
        96,
      ),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 760),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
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
                selected: {_activeTab},
                onSelectionChanged: (selection) {
                  setState(() => _activeTab = selection.first);
                },
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 10,
                runSpacing: 8,
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  FilterChip(
                    selected: includeArchived,
                    label: const Text('Tampilkan kategori terarsip'),
                    onSelected: (_) => ref
                        .read(includeArchivedCategoriesProvider.notifier)
                        .toggle(),
                  ),
                  FilledButton.icon(
                    onPressed: () => _openCategoryDialog(),
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('Tambah kategori'),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              categoriesAsync.when(
                    loading: () => const StateLoadingCard(
                      message: 'Memuat daftar kategori...',
                      height: 160,
                    ),
                    error: (error, _) => StateErrorCard(
                      message: error.toString(),
                      onRetry: () => ref.invalidate(categoriesProvider),
                    ),
                    data: (categories) {
                      final filtered = categories
                          .where((c) => c.type == _activeTab)
                          .toList();
                      if (filtered.isEmpty) {
                        return StateEmptyCard(
                          icon: Icons.category_outlined,
                          title: 'Belum ada kategori ${_activeTab.label.toLowerCase()}',
                          description: 'Buat kategori baru untuk mengelompokkan catatan transaksi Anda.',
                          actionLabel: 'Tambah kategori',
                          onAction: () => _openCategoryDialog(),
                        );
                      }

                      return Card(
                        clipBehavior: Clip.antiAlias,
                        child: Column(
                          children: [
                            for (int i = 0; i < filtered.length; i++) ...[
                              if (i > 0) const Divider(height: 1),
                              _CategoryRow(
                                category: filtered[i],
                                onEdit: () =>
                                    _openCategoryDialog(existing: filtered[i]),
                                onToggleArchive: () =>
                                    _toggleArchive(filtered[i]),
                              ),
                            ],
                          ],
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
          ),
        );

    if (widget.embedded) return content;

    return Scaffold(
      appBar: AppBar(title: const Text('Kelola Kategori')),
      body: SafeArea(child: content),
    );
  }
}

class _CategoryRow extends StatelessWidget {
  const _CategoryRow({
    required this.category,
    required this.onEdit,
    required this.onToggleArchive,
  });

  final Category category;
  final VoidCallback onEdit;
  final VoidCallback onToggleArchive;

  @override
  Widget build(BuildContext context) {
    final color = IconColorMapper.colorFromHex(category.colorHex);
    return ListTile(
      leading: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.14),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(
          IconColorMapper.iconFromName(category.iconName),
          color: color,
          size: 20,
        ),
      ),
      title: Text(
        category.name,
        style: Theme.of(context).textTheme.bodyLarge?.copyWith(
          fontWeight: FontWeight.w500,
        ),
      ),
      subtitle: category.isArchived
          ? Text(
              'Diarsipkan',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: context.financeColors.mutedText,
              ),
            )
          : null,
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          IconButton(
            onPressed: onEdit,
            tooltip: 'Ubah kategori',
            icon: const Icon(Icons.edit_outlined, size: 20),
            constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
          ),
          IconButton(
            onPressed: onToggleArchive,
            tooltip: category.isArchived ? 'Aktifkan kembali' : 'Arsipkan',
            icon: Icon(
              category.isArchived
                  ? Icons.unarchive_outlined
                  : Icons.archive_outlined,
              size: 20,
            ),
            constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
          ),
        ],
      ),
    );
  }
}

class _CategoryFormDialog extends ConsumerStatefulWidget {
  const _CategoryFormDialog({
    this.existing,
    required this.initialType,
  });

  final Category? existing;
  final CategoryType initialType;

  @override
  ConsumerState<_CategoryFormDialog> createState() =>
      _CategoryFormDialogState();
}

class _CategoryFormDialogState extends ConsumerState<_CategoryFormDialog> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late CategoryType _type;
  late String _iconName;
  late String _colorHex;
  bool _isSubmitting = false;
  String? _error;

  bool get _isEditing => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final existing = widget.existing;
    _type = existing?.type ?? widget.initialType;
    _iconName = existing?.iconName ?? 'category';
    _colorHex = existing?.colorHex ?? IconColorMapper.colorHexPalette.first;
    _nameController = TextEditingController(text: existing?.name ?? '');
  }

  @override
  void dispose() {
    _nameController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (!ref.read(isOnlineProvider)) {
      setState(() => _error = 'Sambungkan internet untuk menyimpan kategori.');
      return;
    }

    setState(() {
      _isSubmitting = true;
      _error = null;
    });

    final input = CategoryInput(
      name: _nameController.text.trim(),
      type: _type,
      iconName: _iconName,
      colorHex: _colorHex,
    );

    try {
      final repo = ref.read(categoryRepositoryProvider);
      if (_isEditing) {
        await repo.updateCategory(widget.existing!.id, input);
      } else {
        await repo.createCategory(input);
      }

      invalidateAllFromWidget(ref);
      if (!mounted) return;
      Navigator.of(context).pop(true);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            _isEditing
                ? 'Kategori diperbarui.'
                : 'Kategori berhasil ditambahkan.',
          ),
        ),
      );
    } on DompetkuException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Gagal menyimpan kategori. Silakan coba lagi.');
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
                    _isEditing ? 'Ubah Kategori' : 'Tambah Kategori',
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
            const SizedBox(height: 14),
            TextFormField(
              controller: _nameController,
              enabled: !_isSubmitting,
              maxLength: 50,
              decoration: const InputDecoration(
                labelText: 'Nama kategori',
                hintText: 'Contoh: Kopi, Cicilan, Freelance',
                counterText: '',
              ),
              validator: (value) {
                final trimmed = value?.trim() ?? '';
                if (trimmed.isEmpty) return 'Nama kategori wajib diisi';
                return null;
              },
            ),
            const SizedBox(height: 14),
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
              selected: {_type},
              onSelectionChanged: (_isSubmitting || _isEditing)
                  ? null
                  : (selection) => setState(() => _type = selection.first),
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
              children: IconColorMapper.categoryIcons.map((option) {
                return ChoiceChip(
                  selected: _iconName == option.name,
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
              'Warna',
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
                  : Text(_isEditing ? 'Simpan perubahan' : 'Buat kategori'),
            ),
          ],
        ),
      ),
    );
  }
}
