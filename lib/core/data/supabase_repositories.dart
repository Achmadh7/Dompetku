import 'package:supabase_flutter/supabase_flutter.dart';

import '../../features/analytics/domain/monthly_analytics.dart';
import '../../features/settings/domain/category.dart' as domain;
import '../../features/transactions/domain/transaction_item.dart';
import '../../features/wallets/domain/wallet.dart';
import '../config/supabase_config.dart';
import '../utils/date_formatter.dart';
import 'dompetku_repositories.dart';

AppUserProfile? _mapUser(User? user) {
  if (user == null) return null;
  final meta = user.userMetadata ?? const <String, dynamic>{};
  return AppUserProfile(
    id: user.id,
    email: user.email,
    fullName: (meta['full_name'] as String?) ?? (meta['name'] as String?),
    avatarUrl: (meta['avatar_url'] as String?) ?? (meta['picture'] as String?),
  );
}

String _requireUserId(SupabaseClient client) {
  final userId = client.auth.currentUser?.id;
  if (userId == null) {
    throw const DompetkuException('Sesi login tidak ditemukan. Silakan masuk ulang.');
  }
  return userId;
}

DompetkuException _mapError(Object error) {
  if (error is DompetkuException) return error;
  if (error is AuthException) {
    return DompetkuException('Gagal autentikasi: ${error.message}');
  }
  if (error is PostgrestException) {
    if (error.code == '23505') {
      return const DompetkuException('Data dengan nama yang sama sudah ada.');
    }
    if (error.message.isNotEmpty) {
      return DompetkuException(error.message);
    }
  }
  return const DompetkuException(
    'Tidak dapat terhubung ke Supabase. Periksa koneksi internet Anda.',
  );
}

class SupabaseAuthRepository implements AuthRepository {
  SupabaseAuthRepository(this._client);

  final SupabaseClient _client;

  @override
  AppUserProfile? get currentUser => _mapUser(_client.auth.currentUser);

  @override
  Stream<AppUserProfile?> watchAuthState() {
    return _client.auth.onAuthStateChange.map(
      (event) => _mapUser(event.session?.user),
    );
  }

  @override
  Future<void> signInWithGoogle() async {
    try {
      await _client.auth.signInWithOAuth(
        OAuthProvider.google,
        redirectTo: SupabaseConfig.oauthRedirectUrl,
        authScreenLaunchMode: LaunchMode.platformDefault,
      );
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<void> signOut() async {
    try {
      await _client.auth.signOut();
    } catch (error) {
      throw _mapError(error);
    }
  }
}

class SupabaseWalletRepository implements WalletRepository {
  SupabaseWalletRepository(this._client);

  final SupabaseClient _client;

  @override
  Future<List<Wallet>> fetchWallets({bool includeArchived = false}) async {
    try {
      var query = _client.from('wallets').select();
      if (!includeArchived) {
        query = query.eq('is_archived', false);
      }
      final rows = await query
          .order('is_archived', ascending: true)
          .order('sort_order', ascending: true)
          .order('created_at', ascending: true);
      return rows.map((row) => Wallet.fromJson(row)).toList();
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<Wallet> createWallet(WalletInput input) async {
    try {
      final userId = _requireUserId(_client);
      final row = await _client
          .from('wallets')
          .insert({
            'user_id': userId,
            'name': input.name.trim(),
            'type': input.type.dbValue,
            'initial_balance': input.initialBalance,
            'color_hex': input.colorHex,
            'icon_name': input.iconName,
          })
          .select()
          .single();
      return Wallet.fromJson(row);
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<Wallet> updateWallet(String id, WalletInput input) async {
    try {
      final row = await _client
          .from('wallets')
          .update({
            'name': input.name.trim(),
            'type': input.type.dbValue,
            'initial_balance': input.initialBalance,
            'color_hex': input.colorHex,
            'icon_name': input.iconName,
          })
          .eq('id', id)
          .select()
          .single();
      return Wallet.fromJson(row);
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<void> setWalletArchived(String id, bool isArchived) async {
    try {
      await _client
          .from('wallets')
          .update({'is_archived': isArchived})
          .eq('id', id);
    } catch (error) {
      throw _mapError(error);
    }
  }
}

class SupabaseCategoryRepository implements CategoryRepository {
  SupabaseCategoryRepository(this._client);

  final SupabaseClient _client;

  @override
  Future<List<domain.Category>> fetchCategories({
    bool includeArchived = false,
  }) async {
    try {
      var query = _client.from('categories').select();
      if (!includeArchived) {
        query = query.eq('is_archived', false);
      }
      final rows = await query
          .order('is_archived', ascending: true)
          .order('sort_order', ascending: true)
          .order('name', ascending: true);
      return rows.map((row) => domain.Category.fromJson(row)).toList();
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<domain.Category> createCategory(CategoryInput input) async {
    try {
      final userId = _requireUserId(_client);
      final row = await _client
          .from('categories')
          .insert({
            'user_id': userId,
            'name': input.name.trim(),
            'type': input.type.dbValue,
            'icon_name': input.iconName,
            'color_hex': input.colorHex,
          })
          .select()
          .single();
      return domain.Category.fromJson(row);
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<domain.Category> updateCategory(String id, CategoryInput input) async {
    try {
      final row = await _client
          .from('categories')
          .update({
            'name': input.name.trim(),
            'type': input.type.dbValue,
            'icon_name': input.iconName,
            'color_hex': input.colorHex,
          })
          .eq('id', id)
          .select()
          .single();
      return domain.Category.fromJson(row);
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<void> setCategoryArchived(String id, bool isArchived) async {
    try {
      await _client
          .from('categories')
          .update({'is_archived': isArchived})
          .eq('id', id);
    } catch (error) {
      throw _mapError(error);
    }
  }
}

class SupabaseTransactionRepository implements TransactionRepository {
  SupabaseTransactionRepository(this._client);

  final SupabaseClient _client;

  static const String _selectColumns =
      'id, user_id, wallet_id, destination_wallet_id, category_id, type, amount, transaction_date, note, '
      'wallet:wallets!wallet_id(name), '
      'destination_wallet:wallets!destination_wallet_id(name), '
      'category:categories!category_id(name, icon_name, color_hex)';

  @override
  Future<List<TransactionItem>> fetchMonthlyTransactions(
    MonthPeriod period,
  ) async {
    try {
      final startUtc = period.startLocal.toUtc().toIso8601String();
      final endUtc = period.endExclusiveLocal.toUtc().toIso8601String();
      final rows = await _client
          .from('transactions')
          .select(_selectColumns)
          .gte('transaction_date', startUtc)
          .lt('transaction_date', endUtc)
          .order('transaction_date', ascending: false)
          .order('created_at', ascending: false);
      return rows.map((row) => TransactionItem.fromJson(row)).toList();
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<TransactionItem> createTransaction(TransactionInput input) async {
    try {
      final userId = _requireUserId(_client);
      final trimmedNote = input.note?.trim();
      final row = await _client
          .from('transactions')
          .insert({
            'user_id': userId,
            'wallet_id': input.walletId,
            'destination_wallet_id': input.type == TransactionType.transfer
                ? input.destinationWalletId
                : null,
            'category_id': input.type == TransactionType.transfer
                ? null
                : input.categoryId,
            'type': input.type.dbValue,
            'amount': input.amount,
            'transaction_date': input.transactionDate.toUtc().toIso8601String(),
            'note': (trimmedNote == null || trimmedNote.isEmpty)
                ? null
                : trimmedNote,
          })
          .select(_selectColumns)
          .single();
      return TransactionItem.fromJson(row);
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<TransactionItem> updateTransaction(
    String id,
    TransactionInput input,
  ) async {
    try {
      final trimmedNote = input.note?.trim();
      final row = await _client
          .from('transactions')
          .update({
            'wallet_id': input.walletId,
            'destination_wallet_id': input.type == TransactionType.transfer
                ? input.destinationWalletId
                : null,
            'category_id': input.type == TransactionType.transfer
                ? null
                : input.categoryId,
            'type': input.type.dbValue,
            'amount': input.amount,
            'transaction_date': input.transactionDate.toUtc().toIso8601String(),
            'note': (trimmedNote == null || trimmedNote.isEmpty)
                ? null
                : trimmedNote,
          })
          .eq('id', id)
          .select(_selectColumns)
          .single();
      return TransactionItem.fromJson(row);
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<void> deleteTransaction(String id) async {
    try {
      await _client.from('transactions').delete().eq('id', id);
    } catch (error) {
      throw _mapError(error);
    }
  }
}

class SupabaseAnalyticsRepository implements AnalyticsRepository {
  SupabaseAnalyticsRepository(this._client);

  final SupabaseClient _client;

  @override
  Future<MonthlySummary> fetchMonthlySummary(MonthPeriod period) async {
    try {
      final result = await _client.rpc(
        'get_monthly_summary',
        params: {
          'p_year': period.year,
          'p_month': period.month,
          'p_timezone': DateFormatter.defaultTimezone,
        },
      );

      final Map<String, dynamic> row;
      if (result is List && result.isNotEmpty) {
        row = Map<String, dynamic>.from(result.first as Map);
      } else if (result is Map) {
        row = Map<String, dynamic>.from(result);
      } else {
        return MonthlySummary(
          year: period.year,
          month: period.month,
          totalIncome: 0,
          totalExpense: 0,
          netCashflow: 0,
          prevMonthIncome: 0,
          prevMonthExpense: 0,
          totalWalletBalance: 0,
        );
      }
      return MonthlySummary.fromJson(row);
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<List<MonthlyCashflowPoint>> fetchCashflowTrend(
    MonthPeriod endPeriod, {
    int months = 6,
  }) async {
    try {
      final result = await _client.rpc(
        'get_monthly_cashflow_trend',
        params: {
          'p_months': months,
          'p_end_year': endPeriod.year,
          'p_end_month': endPeriod.month,
          'p_timezone': DateFormatter.defaultTimezone,
        },
      );
      if (result is! List) return const [];
      return result
          .map(
            (item) => MonthlyCashflowPoint.fromJson(
              Map<String, dynamic>.from(item as Map),
            ),
          )
          .toList();
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<List<CategoryBreakdownItem>> fetchCategoryBreakdown(
    MonthPeriod period,
    domain.CategoryType type,
  ) async {
    try {
      final result = await _client.rpc(
        'get_monthly_category_breakdown',
        params: {
          'p_year': period.year,
          'p_month': period.month,
          'p_type': type.dbValue,
          'p_timezone': DateFormatter.defaultTimezone,
        },
      );
      if (result is! List) return const [];
      return result
          .map(
            (item) => CategoryBreakdownItem.fromJson(
              Map<String, dynamic>.from(item as Map),
            ),
          )
          .toList();
    } catch (error) {
      throw _mapError(error);
    }
  }
}
