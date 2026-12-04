import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/theme/app_theme.dart';
import '../../../core/widgets/ios_install_banner.dart';

class SupabaseSetupScreen extends ConsumerWidget {
  const SupabaseSetupScreen({super.key});

  static const String _runCommand =
      'flutter run -d chrome --web-port=8080 '
      '--dart-define=SUPABASE_URL=https://PROYEK_ANDA.supabase.co '
      '--dart-define=SUPABASE_ANON_KEY=KUNCI_ANON_ANDA';

  Future<void> _copyCommand(BuildContext context) async {
    try {
      await Clipboard.setData(const ClipboardData(text: _runCommand));
    } catch (_) {
      // Clipboard channel can be unavailable in constrained browser/test environments.
    }
    if (!context.mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(
          content: Text('Perintah jalankan disalin ke papan klip.'),
        ),
      );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final themeMode = ref.watch(themeModeProvider);
    final scheme = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Dompetku'),
        actions: [
          IconButton(
            onPressed: () {
              final next = isDark ? ThemeMode.light : ThemeMode.dark;
              ref.read(themeModeProvider.notifier).setThemeMode(next);
            },
            tooltip: isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap',
            icon: Icon(
              isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const IosInstallBanner(),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            width: 48,
                            height: 48,
                            decoration: BoxDecoration(
                              color: scheme.primaryContainer,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Icon(
                              Icons.cloud_off_rounded,
                              color: scheme.onPrimaryContainer,
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text(
                            'Konfigurasi Supabase belum diisi',
                            style: Theme.of(context).textTheme.headlineSmall
                                ?.copyWith(fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Dompetku bekerja penuh secara online dengan Supabase. Isi SUPABASE_URL dan SUPABASE_ANON_KEY melalui parameter --dart-define sebelum masuk dengan Google.',
                            style: Theme.of(context).textTheme.bodyMedium
                                ?.copyWith(color: scheme.onSurfaceVariant),
                          ),
                          const SizedBox(height: 20),
                          const _SetupStep(
                            step: '1',
                            text: 'Jalankan migrasi supabase/migrations/0001_initial_schema.sql di SQL Editor Supabase.',
                          ),
                          const SizedBox(height: 10),
                          const _SetupStep(
                            step: '2',
                            text: 'Aktifkan provider Google Sign-In dan daftarkan URL PWA Anda di menu Authentication.',
                          ),
                          const SizedBox(height: 10),
                          const _SetupStep(
                            step: '3',
                            text: 'Jalankan aplikasi dengan kredensial proyek Supabase Anda:',
                          ),
                          const SizedBox(height: 14),
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: scheme.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: SelectableText(
                              _runCommand,
                              style: Theme.of(context).textTheme.bodySmall
                                  ?.copyWith(fontFamily: 'monospace'),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Row(
                            children: [
                              Expanded(
                                child: FilledButton.icon(
                                  onPressed: () => _copyCommand(context),
                                  icon: const Icon(Icons.copy_rounded, size: 18),
                                  label: const Text('Salin perintah'),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          Text(
                            'Tema aktif: ${themeMode.name}. Panduan lengkap tersedia di supabase/README.md.',
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(color: scheme.onSurfaceVariant),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SetupStep extends StatelessWidget {
  const _SetupStep({required this.step, required this.text});

  final String step;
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
            step,
            style: Theme.of(context).textTheme.labelMedium?.copyWith(
              color: scheme.onPrimaryContainer,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Text(text, style: Theme.of(context).textTheme.bodyMedium),
        ),
      ],
    );
  }
}
