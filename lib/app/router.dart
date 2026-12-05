import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/data/app_providers.dart';
import '../features/analytics/presentation/analytics_screen.dart';
import '../features/auth/presentation/login_screen.dart';
import '../features/auth/presentation/firebase_setup_screen.dart';
import '../features/dashboard/presentation/dashboard_screen.dart';
import '../features/settings/presentation/categories_screen.dart';
import '../features/settings/presentation/settings_screen.dart';
import '../features/wallets/presentation/wallets_screen.dart';
import 'adaptive_shell.dart';

class _RouterRefreshNotifier extends ChangeNotifier {
  void notify() => notifyListeners();
}

final routerProvider = Provider<GoRouter>((ref) {
  final refreshNotifier = _RouterRefreshNotifier();
  ref.onDispose(refreshNotifier.dispose);

  ref.listen(appConfigReadyProvider, (_, _) => refreshNotifier.notify());
  ref.listen(authUserProvider, (_, _) => refreshNotifier.notify());
  if (ref.read(appConfigReadyProvider)) {
    final authSub = ref.read(authRepositoryProvider).watchAuthState().listen(
      (_) => refreshNotifier.notify(),
    );
    ref.onDispose(authSub.cancel);
  }

  return GoRouter(
    initialLocation: '/beranda',
    refreshListenable: refreshNotifier,
    redirect: (context, state) {
      final isConfigured = ref.read(appConfigReadyProvider);
      final location = state.matchedLocation;

      if (!isConfigured) {
        return location == '/setup' ? null : '/setup';
      }
      if (location == '/setup') {
        return '/login';
      }

      // Always treat authRepository.currentUser as authoritative so stale cached
      // StreamProvider values cannot block immediate logout/login redirects.
      ref.read(authUserProvider);
      final user = ref.read(authRepositoryProvider).currentUser;

      if (user == null) {
        return location == '/login' ? null : '/login';
      }

      if (location == '/login' || location == '/') {
        return '/beranda';
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/setup',
        builder: (_, _) => const FirebaseSetupScreen(),
      ),
      GoRoute(
        path: '/login',
        builder: (_, _) => const LoginScreen(),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) {
          return AdaptiveShell(navigationShell: navigationShell);
        },
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/beranda',
                builder: (_, _) => const DashboardScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/analitik',
                builder: (_, _) => const AnalyticsScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/dompet',
                builder: (_, _) => const WalletsScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/pengaturan',
                builder: (_, _) => const SettingsScreen(),
                routes: [
                  GoRoute(
                    path: 'kategori',
                    builder: (_, _) => const CategoriesScreen(),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    ],
  );
});
