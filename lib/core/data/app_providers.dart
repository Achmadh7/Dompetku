import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../features/analytics/domain/monthly_analytics.dart';
import '../../features/settings/domain/category.dart';
import '../../features/transactions/domain/transaction_item.dart';
import '../../features/wallets/domain/wallet.dart';
import '../config/supabase_config.dart';
import '../utils/date_formatter.dart';
import 'dompetku_repositories.dart';
import 'supabase_repositories.dart';

final appConfigReadyProvider = Provider<bool>((ref) {
  return SupabaseConfig.isConfigured;
});

final supabaseClientProvider = Provider<SupabaseClient?>((ref) {
  if (!SupabaseConfig.isConfigured) return null;
  return Supabase.instance.client;
});

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  final client = ref.watch(supabaseClientProvider);
  if (client == null) {
    throw StateError('Supabase belum dikonfigurasi.');
  }
  return SupabaseAuthRepository(client);
});

final walletRepositoryProvider = Provider<WalletRepository>((ref) {
  final client = ref.watch(supabaseClientProvider);
  if (client == null) {
    throw StateError('Supabase belum dikonfigurasi.');
  }
  return SupabaseWalletRepository(client);
});

final categoryRepositoryProvider = Provider<CategoryRepository>((ref) {
  final client = ref.watch(supabaseClientProvider);
  if (client == null) {
    throw StateError('Supabase belum dikonfigurasi.');
  }
  return SupabaseCategoryRepository(client);
});

final transactionRepositoryProvider = Provider<TransactionRepository>((ref) {
  final client = ref.watch(supabaseClientProvider);
  if (client == null) {
    throw StateError('Supabase belum dikonfigurasi.');
  }
  return SupabaseTransactionRepository(client);
});

final analyticsRepositoryProvider = Provider<AnalyticsRepository>((ref) {
  final client = ref.watch(supabaseClientProvider);
  if (client == null) {
    throw StateError('Supabase belum dikonfigurasi.');
  }
  return SupabaseAnalyticsRepository(client);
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
  void setPeriod(MonthPeriod period) => state = period;
}

final selectedMonthProvider = NotifierProvider<SelectedMonthNotifier, MonthPeriod>(
  SelectedMonthNotifier.new,
);

class IncludeArchivedWalletsNotifier extends Notifier<bool> {
  @override
  bool build() => false;

  void toggle() => state = !state;
  void set(bool value) => state = value;
}

final includeArchivedWalletsProvider =
    NotifierProvider<IncludeArchivedWalletsNotifier, bool>(
  IncludeArchivedWalletsNotifier.new,
);

class IncludeArchivedCategoriesNotifier extends Notifier<bool> {
  @override
  bool build() => false;

  void toggle() => state = !state;
  void set(bool value) => state = value;
}

final includeArchivedCategoriesProvider =
    NotifierProvider<IncludeArchivedCategoriesNotifier, bool>(
  IncludeArchivedCategoriesNotifier.new,
);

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
  final client = ref.watch(supabaseClientProvider);
  final user = ref.watch(authUserProvider).asData?.value;
  if (client == null || user == null) return;

  final channel = client
      .channel('dompetku_user_${user.id}')
      .onPostgresChanges(
        event: PostgresChangeEvent.all,
        schema: 'public',
        table: 'transactions',
        filter: PostgresChangeFilter(
          type: PostgresChangeFilterType.eq,
          column: 'user_id',
          value: user.id,
        ),
        callback: (_) => invalidateFinancialData(ref),
      )
      .onPostgresChanges(
        event: PostgresChangeEvent.all,
        schema: 'public',
        table: 'wallets',
        filter: PostgresChangeFilter(
          type: PostgresChangeFilterType.eq,
          column: 'user_id',
          value: user.id,
        ),
        callback: (_) => invalidateFinancialData(ref),
      )
      .subscribe();

  ref.onDispose(() {
    unawaited(client.removeChannel(channel));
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
