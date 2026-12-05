import 'package:flutter/foundation.dart';

import '../../features/analytics/domain/monthly_analytics.dart';
import '../../features/settings/domain/category.dart' as domain;
import '../../features/transactions/domain/transaction_item.dart';
import '../../features/wallets/domain/wallet.dart';
import '../utils/date_formatter.dart';

class DompetkuException implements Exception {
  const DompetkuException(this.message);

  final String message;

  @override
  String toString() => message;
}

@immutable
class AppUserProfile {
  const AppUserProfile({
    required this.id,
    this.email,
    this.fullName,
    this.avatarUrl,
  });

  final String id;
  final String? email;
  final String? fullName;
  final String? avatarUrl;

  String get displayName {
    final trimmed = fullName?.trim() ?? '';
    if (trimmed.isNotEmpty) return trimmed;
    final mail = email?.trim() ?? '';
    if (mail.isNotEmpty) return mail.split('@').first;
    return 'Pengguna Dompetku';
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        other is AppUserProfile &&
            other.id == id &&
            other.email == email &&
            other.fullName == fullName &&
            other.avatarUrl == avatarUrl;
  }

  @override
  int get hashCode => Object.hash(id, email, fullName, avatarUrl);
}

@immutable
class WalletInput {
  const WalletInput({
    required this.name,
    required this.type,
    required this.initialBalance,
    required this.colorHex,
    required this.iconName,
  });

  final String name;
  final WalletType type;
  final double initialBalance;
  final String colorHex;
  final String iconName;
}

@immutable
class CategoryInput {
  const CategoryInput({
    required this.name,
    required this.type,
    required this.iconName,
    required this.colorHex,
  });

  final String name;
  final domain.CategoryType type;
  final String iconName;
  final String colorHex;
}

@immutable
class TransactionInput {
  const TransactionInput({
    required this.walletId,
    required this.type,
    required this.amount,
    required this.transactionDate,
    this.destinationWalletId,
    this.categoryId,
    this.note,
  });

  final String walletId;
  final String? destinationWalletId;
  final String? categoryId;
  final TransactionType type;
  final double amount;
  final DateTime transactionDate;
  final String? note;
}

abstract interface class AuthRepository {
  Stream<AppUserProfile?> watchAuthState();
  AppUserProfile? get currentUser;
  Future<void> signInWithGoogle();
  Future<void> signOut();
}

abstract interface class WalletRepository {
  Future<List<Wallet>> fetchWallets({bool includeArchived = false});
  Future<Wallet> createWallet(WalletInput input);
  Future<Wallet> updateWallet(String id, WalletInput input);
  Future<void> setWalletArchived(String id, bool isArchived);
}

abstract interface class CategoryRepository {
  Future<List<domain.Category>> fetchCategories({bool includeArchived = false});
  Future<domain.Category> createCategory(CategoryInput input);
  Future<domain.Category> updateCategory(String id, CategoryInput input);
  Future<void> setCategoryArchived(String id, bool isArchived);
}

abstract interface class TransactionRepository {
  Future<List<TransactionItem>> fetchMonthlyTransactions(MonthPeriod period);
  Future<TransactionItem> createTransaction(TransactionInput input);
  Future<TransactionItem> updateTransaction(String id, TransactionInput input);
  Future<void> deleteTransaction(String id);
}

abstract interface class AnalyticsRepository {
  Future<MonthlySummary> fetchMonthlySummary(MonthPeriod period);
  Future<List<MonthlyCashflowPoint>> fetchCashflowTrend(
    MonthPeriod endPeriod, {
    int months = 6,
  });
  Future<List<CategoryBreakdownItem>> fetchCategoryBreakdown(
    MonthPeriod period,
    domain.CategoryType type,
  );
}
