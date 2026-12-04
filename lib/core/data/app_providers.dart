import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/analytics/domain/monthly_analytics.dart';
import '../../features/settings/domain/category.dart';
import '../../features/transactions/domain/transaction_item.dart';
import '../../features/wallets/domain/wallet.dart';
import '../config/firebase_config.dart';
import '../utils/date_formatter.dart';
import 'dompetku_repositories.dart';
import 'firebase_repositories.dart';

final appConfigReadyProvider = Provider<bool>((ref) {
  return FirebaseConfig.isConfigured;
});

final firebaseAuthProvider = Provider<FirebaseAuth?>((ref) {
  if (Firebase.apps.isEmpty) return null;
  return FirebaseAuth.instance;
});

final firestoreProvider = Provider<FirebaseFirestore?>((ref) {
  if (Firebase.apps.isEmpty) return null;
  return FirebaseFirestore.instance;
});

final _userSeederProvider = Provider<FirestoreUserSeeder>((ref) {
  final auth = ref.watch(firebaseAuthProvider);
  final firestore = ref.watch(firestoreProvider);
  if (auth == null || firestore == null) {
    throw StateError('Firebase belum diinisialisasi.');
  }
  return FirestoreUserSeeder(auth, firestore);
});

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  final auth = ref.watch(firebaseAuthProvider);
  if (auth == null) {
    throw StateError('Firebase belum diinisialisasi.');
  }
  final repo = FirebaseAuthRepository(auth, ref.watch(_userSeederProvider));
  ref.onDispose(repo.dispose);
  return repo;
});

T _buildFirestoreRepo<T>(
  Ref ref,
  T Function(FirebaseFirestore firestore, FirestoreUserSeeder seeder) factory,
) {
  final firestore = ref.watch(firestoreProvider);
  if (firestore == null) {
    throw StateError('Firebase belum diinisialisasi.');
  }
  return factory(firestore, ref.watch(_userSeederProvider));
}

final walletRepositoryProvider = Provider<WalletRepository>((ref) {
  return _buildFirestoreRepo(ref, FirestoreWalletRepository.new);
});

final categoryRepositoryProvider = Provider<CategoryRepository>((ref) {
  return _buildFirestoreRepo(ref, FirestoreCategoryRepository.new);
});

final transactionRepositoryProvider = Provider<TransactionRepository>((ref) {
  return _buildFirestoreRepo(ref, FirestoreTransactionRepository.new);
});

final analyticsRepositoryProvider = Provider<AnalyticsRepository>((ref) {
  return _buildFirestoreRepo(ref, FirestoreAnalyticsRepository.new);
});

final authUserProvider = StreamProvider<AppUserProfile?>((ref) {
  final ready = ref.watch(appConfigReadyProvider);
  if (!ready) {
    return Stream<AppUserProfile?>.value(null);
  }
  final repo = ref.watch(authRepositoryProvider);
  return _prependCurrentUser(repo);
});

Stream<AppUserProfile?> _prependCurrentUser(AuthRepository repo) async* {
  yield repo.currentUser;
  yield* repo.watchAuthState();
}

class SelectedMonthNotifier extends Notifier<MonthPeriod> {
  @override
  MonthPeriod build() => MonthPeriod.current();

  void previousMonth() => state = state.previous;
  void nextMonth() => state = state.next;
  void resetToCurrent() => state = MonthPeriod.current();
}

final selectedMonthProvider = NotifierProvider<SelectedMonthNotifier, MonthPeriod>(
  SelectedMonthNotifier.new,
);

class BoolToggleNotifier extends Notifier<bool> {
  @override
  bool build() => false;

  void toggle() => state = !state;
}

final includeArchivedWalletsProvider =
    NotifierProvider<BoolToggleNotifier, bool>(BoolToggleNotifier.new);

final includeArchivedCategoriesProvider =
    NotifierProvider<BoolToggleNotifier, bool>(BoolToggleNotifier.new);

class AnalyticsCategoryTypeNotifier extends Notifier<CategoryType> {
  @override
  CategoryType build() => CategoryType.expense;

  void setType(CategoryType type) => state = type;
}

final analyticsCategoryTypeProvider =
    NotifierProvider<AnalyticsCategoryTypeNotifier, CategoryType>(
  AnalyticsCategoryTypeNotifier.new,
);

final walletsProvider = FutureProvider<List<Wallet>>((ref) async {
  final includeArchived = ref.watch(includeArchivedWalletsProvider);
  return ref.watch(walletRepositoryProvider).fetchWallets(
    includeArchived: includeArchived,
  );
});

final activeWalletsProvider = FutureProvider<List<Wallet>>((ref) async {
  return ref.watch(walletRepositoryProvider).fetchWallets(
    includeArchived: false,
  );
});

final categoriesProvider = FutureProvider<List<Category>>((ref) async {
  final includeArchived = ref.watch(includeArchivedCategoriesProvider);
  return ref.watch(categoryRepositoryProvider).fetchCategories(
    includeArchived: includeArchived,
  );
});

final activeCategoriesProvider = FutureProvider<List<Category>>((ref) async {
  return ref.watch(categoryRepositoryProvider).fetchCategories(
    includeArchived: false,
  );
});

final monthlyTransactionsProvider = FutureProvider<List<TransactionItem>>((ref) {
  final period = ref.watch(selectedMonthProvider);
  return ref.watch(transactionRepositoryProvider).fetchMonthlyTransactions(
    period,
  );
});

final monthlySummaryProvider = FutureProvider<MonthlySummary>((ref) {
  final period = ref.watch(selectedMonthProvider);
  return ref.watch(analyticsRepositoryProvider).fetchMonthlySummary(period);
});

final cashflowTrendProvider = FutureProvider<List<MonthlyCashflowPoint>>((ref) {
  final period = ref.watch(selectedMonthProvider);
  return ref.watch(analyticsRepositoryProvider).fetchCashflowTrend(period);
});

final categoryBreakdownProvider = FutureProvider<List<CategoryBreakdownItem>>((
  ref,
) {
  final period = ref.watch(selectedMonthProvider);
  final type = ref.watch(analyticsCategoryTypeProvider);
  return ref.watch(analyticsRepositoryProvider).fetchCategoryBreakdown(
    period,
    type,
  );
});

/// Keeps wallet balances and monthly reports fresh when another device edits data.
final realtimeSyncProvider = Provider<void>((ref) {
  final ready = ref.watch(appConfigReadyProvider);
  final firestore = ref.watch(firestoreProvider);
  final user = ref.watch(authUserProvider).asData?.value;
  if (!ready || firestore == null || user == null) return;

  final userDoc = firestore.collection('users').doc(user.id);
  final txSub = userDoc
      .collection('transactions')
      .snapshots()
      .skip(1)
      .listen((_) => invalidateFinancialData(ref));
  final walletSub = userDoc
      .collection('wallets')
      .snapshots()
      .skip(1)
      .listen((_) => invalidateFinancialData(ref));

  ref.onDispose(() {
    unawaited(txSub.cancel());
    unawaited(walletSub.cancel());
  });
});

void invalidateFinancialData(Ref ref) {
  ref.invalidate(walletsProvider);
  ref.invalidate(activeWalletsProvider);
  ref.invalidate(monthlyTransactionsProvider);
  ref.invalidate(monthlySummaryProvider);
  ref.invalidate(cashflowTrendProvider);
  ref.invalidate(categoryBreakdownProvider);
}

void invalidateAllFromWidget(WidgetRef ref) {
  ref.invalidate(walletsProvider);
  ref.invalidate(activeWalletsProvider);
  ref.invalidate(categoriesProvider);
  ref.invalidate(activeCategoriesProvider);
  ref.invalidate(monthlyTransactionsProvider);
  ref.invalidate(monthlySummaryProvider);
  ref.invalidate(cashflowTrendProvider);
  ref.invalidate(categoryBreakdownProvider);
}
