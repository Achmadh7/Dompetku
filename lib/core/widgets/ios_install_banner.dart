import 'package:material_ui/material_ui.dart';

import '../utils/ios_pwa_helper.dart';

class IosInstallBanner extends StatefulWidget {
  const IosInstallBanner({super.key, this.forceVisibleForTest = false});

  final bool forceVisibleForTest;

  @override
  State<IosInstallBanner> createState() => _IosInstallBannerState();
}

class _IosInstallBannerState extends State<IosInstallBanner> {
  bool _dismissed = false;

  @override
  Widget build(BuildContext context) {
    if (_dismissed) return const SizedBox.shrink();

    final status = IosPwaHelper.detect();
    if (!widget.forceVisibleForTest && !status.shouldShowInstallPrompt) {
      return const SizedBox.shrink();
    }

    final scheme = Theme.of(context).colorScheme;
    return Card(
      color: scheme.primaryContainer.withValues(alpha: 0.45),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.install_mobile_rounded,
                  color: scheme.primary,
                  size: 20,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Pasang Dompetku di iPhone',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                IconButton(
                  onPressed: () => setState(() => _dismissed = true),
                  tooltip: 'Tutup panduan',
                  icon: const Icon(Icons.close_rounded, size: 18),
                  constraints: const BoxConstraints(
                    minWidth: 44,
                    minHeight: 44,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'Buka lewat Safari, ketuk ikon Bagikan, lalu pilih Tambah ke Layar Utama agar tampil layar penuh seperti aplikasi.',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: scheme.onSurface,
              ),
            ),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => showIosInstallGuideDialog(context),
                icon: const Icon(Icons.ios_share_rounded, size: 18),
                label: const Text('Lihat langkah lengkap'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

Future<void> showIosInstallGuideDialog(BuildContext context) {
  return showDialog<void>(
    context: context,
    builder: (dialogContext) {
      return AlertDialog(
        title: const Text('Pasang di Layar Utama iPhone'),
        content: const Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _StepRow(
              number: '1',
              text: 'Pastikan halaman ini dibuka menggunakan browser Safari di iPhone atau iPad.',
            ),
            SizedBox(height: 10),
            _StepRow(
              number: '2',
              text: 'Ketuk tombol Bagikan (ikon kotak dengan panah ke atas) di bilah Safari.',
            ),
            SizedBox(height: 10),
            _StepRow(
              number: '3',
              text: 'Gulir ke bawah lalu pilih "Tambah ke Layar Utama" (Add to Home Screen) dan ketuk Tambah.',
            ),
          ],
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Mengerti'),
          ),
        ],
      );
    },
  );
}

class _StepRow extends StatelessWidget {
  const _StepRow({required this.number, required this.text});

  final String number;
  final String text;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 24,
          height: 24,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: scheme.primaryContainer,
            borderRadius: BorderRadius.circular(8),
          ),
          child: Text(
            number,
            style: Theme.of(context).textTheme.labelMedium?.copyWith(
              color: scheme.onPrimaryContainer,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(child: Text(text)),
      ],
    );
  }
}
