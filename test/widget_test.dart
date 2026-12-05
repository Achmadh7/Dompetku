import 'package:dompetku/app/adaptive_shell.dart';
import 'package:dompetku/app/app.dart';
import 'package:dompetku/core/data/app_providers.dart';
import 'package:dompetku/core/data/dompetku_repositories.dart';
import 'package:dompetku/core/network/connectivity_provider.dart';
import 'package:dompetku/core/widgets/ios_install_banner.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'test_fakes.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('id_ID');
  });

  Widget buildApp({
    required bool configured,
    FakeAuthRepository? authRepo,
    InMemoryDompetkuStore? store,
    bool online = true,
  }) {
    final fakeAuth = authRepo ?? FakeAuthRepository();
    final fakeStore = store ?? InMemoryDompetkuStore();
    return ProviderScope(
      retry: (_, _) => null,
      overrides: [
        appConfigReadyProvider.overrideWithValue(configured),
        authRepositoryProvider.overrideWithValue(fakeAuth),
        walletRepositoryProvider.overrideWithValue(fakeStore),
        categoryRepositoryProvider.overrideWithValue(fakeStore),
        transactionRepositoryProvider.overrideWithValue(fakeStore),
        analyticsRepositoryProvider.overrideWithValue(fakeStore),
        isOnlineProvider.overrideWithValue(online),
      ],
      child: const DompetkuApp(),
    );
  }

  testWidgets('shows FirebaseSetupScreen when config is unavailable', (
    tester,
  ) async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
          if (call.method == 'Clipboard.setData') return null;
          return null;
        });
    addTearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null);
    });

    await tester.pumpWidget(buildApp(configured: false));
    await tester.pumpAndSettle();

    expect(find.text('Konfigurasi Firebase belum diisi'), findsOneWidget);
    expect(find.text('Salin perintah'), findsOneWidget);

    await tester.ensureVisible(find.text('Salin perintah'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Salin perintah'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(
      find.text('Perintah jalankan disalin ke papan klip.'),
      findsOneWidget,
    );
  });

  testWidgets('authenticates from LoginScreen into Beranda', (tester) async {
    final auth = FakeAuthRepository();
    addTearDown(auth.dispose);

    await tester.pumpWidget(buildApp(configured: true, authRepo: auth));
    await tester.pumpAndSettle();

    expect(find.text('Masuk dengan Google'), findsOneWidget);

    await tester.tap(find.text('Masuk dengan Google'));
    await tester.pumpAndSettle();

    expect(find.text('Saldo saat ini'), findsOneWidget);
    expect(find.text('Riwayat Transaksi'), findsOneWidget);
    expect(find.text('+Rp 4.900.000'), findsOneWidget);
  });

  testWidgets('records expense with note and navigates Kategori on mobile', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() => tester.view.resetPhysicalSize());

    final auth = FakeAuthRepository(
      initialUser: const AppUserProfile(
        id: 'user-1',
        email: 'rina@dompetku.id',
        fullName: 'Rina Pratama',
      ),
    );
    addTearDown(auth.dispose);
    final store = InMemoryDompetkuStore();

    await tester.pumpWidget(
      buildApp(configured: true, authRepo: auth, store: store),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Catat'));
    await tester.pumpAndSettle();

    expect(find.text('Catat Transaksi'), findsOneWidget);
    await tester.enterText(find.byType(TextFormField).first, '50000');
    await tester.enterText(find.byType(TextFormField).last, 'Beli kopi');
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Simpan transaksi'));
    await tester.tap(find.text('Simpan transaksi'));
    await tester.pumpAndSettle();

    expect(find.text('Rp 150.000'), findsOneWidget);
    expect(find.text('+Rp 4.850.000'), findsOneWidget);
    expect(find.textContaining('Beli kopi'), findsOneWidget);

    await tester.tap(find.text('Kategori'));
    await tester.pumpAndSettle();
    expect(find.text('Makan & Minum'), findsOneWidget);

    await tester.tap(find.text('Beranda'));
    await tester.pumpAndSettle();
    expect(find.text('Saldo saat ini'), findsOneWidget);
  });

  testWidgets('supports tablet layout and category management', (tester) async {
    tester.view.physicalSize = const Size(768, 1024);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() => tester.view.resetPhysicalSize());

    final auth = FakeAuthRepository(
      initialUser: const AppUserProfile(
        id: 'user-1',
        email: 'rina@dompetku.id',
        fullName: 'Rina Pratama',
      ),
    );
    addTearDown(auth.dispose);

    await tester.pumpWidget(buildApp(configured: true, authRepo: auth));
    await tester.pumpAndSettle();

    expect(find.byKey(AdaptiveShell.pillDockKey), findsOneWidget);
    final dockTop = tester.getTopLeft(find.byKey(AdaptiveShell.pillDockKey)).dy;
    expect(dockTop, lessThan(40));
    await tester.tap(find.byTooltip('Pengaturan'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Kelola kategori'));
    await tester.pumpAndSettle();
    expect(find.text('Makan & Minum'), findsOneWidget);

    await tester.tap(find.text('Tambah kategori'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).first, 'Kopi Pagi');
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Buat kategori'));
    await tester.tap(find.text('Buat kategori'));
    await tester.pumpAndSettle();
    expect(find.text('Kopi Pagi'), findsOneWidget);
  });

  testWidgets('navigates Analitik, Pengaturan, and desktop rail collapse', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() => tester.view.resetPhysicalSize());

    final auth = FakeAuthRepository(
      initialUser: const AppUserProfile(
        id: 'user-1',
        email: 'rina@dompetku.id',
        fullName: 'Rina Pratama',
      ),
    );
    addTearDown(auth.dispose);

    await tester.pumpWidget(buildApp(configured: true, authRepo: auth));
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Ciutkan menu'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Perluas menu'), findsOneWidget);

    await tester.tap(find.byTooltip('Analitik'));
    await tester.pumpAndSettle();
    expect(
      find.text('Pemasukan vs Pengeluaran (6 Bulan Terakhir)'),
      findsOneWidget,
    );
    expect(find.text('Makan & Minum'), findsOneWidget);

    await tester.tap(find.byTooltip('Pengaturan'));
    await tester.pumpAndSettle();
    expect(find.text('Rina Pratama'), findsOneWidget);

    await tester.tap(find.text('Gelap'));
    await tester.pumpAndSettle();
  });

  testWidgets('renders OfflineBanner, Error state, and iOS install guide', (
    tester,
  ) async {
    final auth = FakeAuthRepository(
      initialUser: const AppUserProfile(
        id: 'user-1',
        email: 'rina@dompetku.id',
        fullName: 'Rina Pratama',
      ),
    );
    addTearDown(auth.dispose);
    final failingStore = InMemoryDompetkuStore(failSummary: true);

    await tester.pumpWidget(
      buildApp(
        configured: true,
        authRepo: auth,
        store: failingStore,
        online: false,
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text(
        'Koneksi internet terputus. Sambungkan jaringan untuk mencatat atau menyinkronkan data.',
      ),
      findsOneWidget,
    );
    expect(find.text('Gagal memuat data'), findsOneWidget);
    expect(find.text('Coba lagi'), findsOneWidget);

    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: IosInstallBanner(forceVisibleForTest: true),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Pasang Dompetku di iPhone'), findsOneWidget);
    await tester.tap(find.text('Lihat langkah lengkap'));
    await tester.pumpAndSettle();
    expect(find.text('Pasang di Layar Utama iPhone'), findsOneWidget);
  });

  testWidgets(
    'navigates immediately on login and logout even without stream emissions',
    (tester) async {
      final auth = FakeAuthRepository(emitStreamEvents: false);
      addTearDown(auth.dispose);

      await tester.pumpWidget(buildApp(configured: true, authRepo: auth));
      await tester.pumpAndSettle();

      expect(find.text('Masuk dengan Google'), findsOneWidget);

      await tester.tap(find.text('Masuk dengan Google'));
      await tester.pumpAndSettle();

      expect(find.text('Saldo saat ini'), findsOneWidget);

      await tester.tap(find.text('Pengaturan'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Keluar dari akun'));
      await tester.tap(find.text('Keluar dari akun'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Keluar'));
      await tester.pumpAndSettle();

      expect(find.text('Masuk dengan Google'), findsOneWidget);
    },
  );

  test('AppUserProfile value equality prevents redundant realtime resyncs', () {
    const a = AppUserProfile(
      id: 'u1',
      email: 'a@dompetku.id',
      fullName: 'A',
      avatarUrl: 'https://example.com/a.png',
    );
    const b = AppUserProfile(
      id: 'u1',
      email: 'a@dompetku.id',
      fullName: 'A',
      avatarUrl: 'https://example.com/a.png',
    );
    expect(a, equals(b));
    expect(a.hashCode, equals(b.hashCode));
  });
}
