import 'dart:async';

import 'package:dompetku/core/data/dompetku_repositories.dart';
import 'package:dompetku/core/utils/date_formatter.dart';
import 'package:dompetku/features/analytics/domain/monthly_analytics.dart';
import 'package:dompetku/features/settings/domain/category.dart';
import 'package:dompetku/features/transactions/domain/transaction_item.dart';
import 'package:dompetku/features/wallets/domain/wallet.dart';

class FakeAuthRepository implements AuthRepository {
  FakeAuthRepository({AppUserProfile? initialUser}) : _current = initialUser;

  final StreamController<AppUserProfile?> _controller =
      StreamController<AppUserProfile?>.broadcast();
  AppUserProfile? _current;

  @override
  AppUserProfile? get currentUser => _current;

  @override
  Stream<AppUserProfile?> watchAuthState() => _controller.stream;

  @override
  Future<void> signInWithGoogle() async {
    _current = const AppUserProfile(
      id: 'user-1',
      email: 'rina@dompetku.id',
      fullName: 'Rina Pratama',
    );
    _controller.add(_current);
  }

  @override
  Future<void> signOut() async {
    _current = null;
    _controller.add(null);
  }

  void dispose() {
    unawaited(_controller.close());
  }
}

class InMemoryDompetkuStore
    implements
        WalletRepository,
        CategoryRepository,
        TransactionRepository,
        AnalyticsRepository {
  InMemoryDompetkuStore({bool empty = false, this.failSummary = false}) {
    if (!empty) {
      wallets.addAll([
        const Wallet(
          id: 'w-cash',
          userId: 'user-1',
          name: 'Tunai',
          type: WalletType.cash,
          initialBalance: 400000,
          currentBalance: 400000,
          colorHex: '#0F766E',
          iconName: 'payments',
          sortOrder: 1,
          isArchived: false,
        ),
        const Wallet(
          id: 'w-bca',
          userId: 'user-1',
          name: 'BCA Utama',
          type: WalletType.bank,
          initialBalance: 1000000,
          currentBalance: 1000000,
          colorHex: '#0284C7',
          iconName: 'account_balance',
          sortOrder: 2,
          isArchived: false,
        ),
      ]);

      categories.addAll([
        const Category(
          id: 'c-food',
          userId: 'user-1',
          name: 'Makan & Minum',
          type: CategoryType.expense,
          iconName: 'restaurant',
          colorHex: '#EA580C',
          sortOrder: 1,
          isDefault: true,
          isArchived: false,
        ),
        const Category(
          id: 'c-transport',
          userId: 'user-1',
          name: 'Transportasi',
          type: CategoryType.expense,
          iconName: 'directions_car',
          colorHex: '#0284C7',
          sortOrder: 2,
          isDefault: true,
          isArchived: false,
        ),
        const Category(
          id: 'c-salary',
          userId: 'user-1',
          name: 'Gaji',
          type: CategoryType.income,
          iconName: 'work',
          colorHex: '#059669',
          sortOrder: 1,
          isDefault: true,
          isArchived: false,
        ),
      ]);

      final now = DateTime.now();
      _insertRaw(
        TransactionInput(
          walletId: 'w-bca',
          categoryId: 'c-salary',
          type: TransactionType.income,
          amount: 5000000,
          transactionDate: DateTime(now.year, now.month, now.day, 9, 0),
          note: 'Gaji bulanan',
        ),
      );
      _insertRaw(
        TransactionInput(
          walletId: 'w-cash',
          categoryId: 'c-food',
          type: TransactionType.expense,
          amount: 100000,
          transactionDate: DateTime(now.year, now.month, now.day, 12, 30),
          note: 'Makan siang',
        ),
      );
    }
  }

  final bool failSummary;
  final List<Wallet> wallets = [];
  final List<Category> categories = [];
  final List<TransactionItem> transactions = [];
  int _seq = 1;

  String _nextId(String prefix) => '$prefix-${_seq++}';

  @override
  Future<List<Wallet>> fetchWallets({bool includeArchived = false}) async {
    return wallets
        .where((w) => includeArchived || !w.isArchived)
        .toList();
  }

  @override
  Future<Wallet> createWallet(WalletInput input) async {
    final wallet = Wallet(
      id: _nextId('w'),
      userId: 'user-1',
      name: input.name,
      type: input.type,
      initialBalance: input.initialBalance,
      currentBalance: input.initialBalance,
      colorHex: input.colorHex,
      iconName: input.iconName,
      sortOrder: wallets.length + 1,
      isArchived: false,
    );
    wallets.add(wallet);
    return wallet;
  }

  @override
  Future<Wallet> updateWallet(String id, WalletInput input) async {
    final idx = wallets.indexWhere((w) => w.id == id);
    final old = wallets[idx];
    final diff = input.initialBalance - old.initialBalance;
    final updated = old.copyWith(
      name: input.name,
      type: input.type,
      initialBalance: input.initialBalance,
      currentBalance: old.currentBalance + diff,
      colorHex: input.colorHex,
      iconName: input.iconName,
    );
    wallets[idx] = updated;
    return updated;
  }

  @override
  Future<void> setWalletArchived(String id, bool isArchived) async {
    final idx = wallets.indexWhere((w) => w.id == id);
    wallets[idx] = wallets[idx].copyWith(isArchived: isArchived);
  }

  @override
  Future<List<Category>> fetchCategories({bool includeArchived = false}) async {
    return categories
        .where((c) => includeArchived || !c.isArchived)
        .toList();
  }

  @override
  Future<Category> createCategory(CategoryInput input) async {
    final category = Category(
      id: _nextId('c'),
      userId: 'user-1',
      name: input.name,
      type: input.type,
      iconName: input.iconName,
      colorHex: input.colorHex,
      sortOrder: categories.length + 1,
      isDefault: false,
      isArchived: false,
    );
    categories.add(category);
    return category;
  }

  @override
  Future<Category> updateCategory(String id, CategoryInput input) async {
    final idx = categories.indexWhere((c) => c.id == id);
    final updated = categories[idx].copyWith(
      name: input.name,
      type: input.type,
      iconName: input.iconName,
      colorHex: input.colorHex,
    );
    categories[idx] = updated;
    return updated;
  }

  @override
  Future<void> setCategoryArchived(String id, bool isArchived) async {
    final idx = categories.indexWhere((c) => c.id == id);
    categories[idx] = categories[idx].copyWith(isArchived: isArchived);
  }

  TransactionItem _insertRaw(TransactionInput input, {String? fixedId}) {
    final wallet = wallets.firstWhere((w) => w.id == input.walletId);
    final destWallet = input.destinationWalletId == null
        ? null
        : wallets.firstWhere((w) => w.id == input.destinationWalletId);
    final category = input.categoryId == null
        ? null
        : categories.firstWhere((c) => c.id == input.categoryId);

    _applyBalance(input, 1);

    final item = TransactionItem(
      id: fixedId ?? _nextId('tx'),
      userId: 'user-1',
      walletId: input.walletId,
      destinationWalletId: input.destinationWalletId,
      categoryId: input.categoryId,
      type: input.type,
      amount: input.amount,
      transactionDate: input.transactionDate,
      note: input.note?.trim().isEmpty == true ? null : input.note?.trim(),
      walletName: wallet.name,
      destinationWalletName: destWallet?.name,
      categoryName: category?.name,
      categoryIconName: category?.iconName,
      categoryColorHex: category?.colorHex,
    );
    transactions.insert(0, item);
    return item;
  }

  void _applyBalance(TransactionInput input, double multiplier) {
    final wIdx = wallets.indexWhere((w) => w.id == input.walletId);
    if (input.type == TransactionType.income) {
      wallets[wIdx] = wallets[wIdx].copyWith(
        currentBalance: wallets[wIdx].currentBalance + input.amount * multiplier,
      );
    } else if (input.type == TransactionType.expense) {
      wallets[wIdx] = wallets[wIdx].copyWith(
        currentBalance: wallets[wIdx].currentBalance - input.amount * multiplier,
      );
    } else {
      wallets[wIdx] = wallets[wIdx].copyWith(
        currentBalance: wallets[wIdx].currentBalance - input.amount * multiplier,
      );
      final dIdx = wallets.indexWhere((w) => w.id == input.destinationWalletId);
      wallets[dIdx] = wallets[dIdx].copyWith(
        currentBalance: wallets[dIdx].currentBalance + input.amount * multiplier,
      );
    }
  }

  @override
  Future<List<TransactionItem>> fetchMonthlyTransactions(
    MonthPeriod period,
  ) async {
    return transactions.where((item) {
      final dt = item.transactionDate.toLocal();
      return dt.year == period.year && dt.month == period.month;
    }).toList();
  }

  @override
  Future<TransactionItem> createTransaction(TransactionInput input) async {
    return _insertRaw(input);
  }

  @override
  Future<TransactionItem> updateTransaction(
    String id,
    TransactionInput input,
  ) async {
    final idx = transactions.indexWhere((t) => t.id == id);
    final old = transactions[idx];
    _applyBalance(
      TransactionInput(
        walletId: old.walletId,
        destinationWalletId: old.destinationWalletId,
        categoryId: old.categoryId,
        type: old.type,
        amount: old.amount,
        transactionDate: old.transactionDate,
      ),
      -1,
    );
    transactions.removeAt(idx);
    return _insertRaw(input, fixedId: id);
  }

  @override
  Future<void> deleteTransaction(String id) async {
    final idx = transactions.indexWhere((t) => t.id == id);
    final old = transactions[idx];
    _applyBalance(
      TransactionInput(
        walletId: old.walletId,
        destinationWalletId: old.destinationWalletId,
        categoryId: old.categoryId,
        type: old.type,
        amount: old.amount,
        transactionDate: old.transactionDate,
      ),
      -1,
    );
    transactions.removeAt(idx);
  }

  @override
  Future<MonthlySummary> fetchMonthlySummary(MonthPeriod period) async {
    if (failSummary) {
      throw const DompetkuException('Koneksi simulasi gagal.');
    }
    double sumType(MonthPeriod p, TransactionType type) {
      return transactions
          .where((t) {
            final dt = t.transactionDate.toLocal();
            return t.type == type && dt.year == p.year && dt.month == p.month;
          })
          .fold<double>(0, (sum, t) => sum + t.amount);
    }

    final inc = sumType(period, TransactionType.income);
    final exp = sumType(period, TransactionType.expense);
    final prevInc = sumType(period.previous, TransactionType.income);
    final prevExp = sumType(period.previous, TransactionType.expense);
    final totalBalance = wallets
        .where((w) => !w.isArchived)
        .fold<double>(0, (sum, w) => sum + w.currentBalance);

    return MonthlySummary(
      year: period.year,
      month: period.month,
      totalIncome: inc,
      totalExpense: exp,
      netCashflow: inc - exp,
      prevMonthIncome: prevInc,
      prevMonthExpense: prevExp,
      totalWalletBalance: totalBalance,
    );
  }

  @override
  Future<List<MonthlyCashflowPoint>> fetchCashflowTrend(
    MonthPeriod endPeriod, {
    int months = 6,
  }) async {
    final points = <MonthlyCashflowPoint>[];
    var cursor = endPeriod;
    final reversedPeriods = <MonthPeriod>[];
    for (int i = 0; i < months; i++) {
      reversedPeriods.add(cursor);
      cursor = cursor.previous;
    }
    for (final p in reversedPeriods.reversed) {
      double inc = 0;
      double exp = 0;
      for (final t in transactions) {
        final dt = t.transactionDate.toLocal();
        if (dt.year == p.year && dt.month == p.month) {
          if (t.type == TransactionType.income) inc += t.amount;
          if (t.type == TransactionType.expense) exp += t.amount;
        }
      }
      points.add(
        MonthlyCashflowPoint(
          year: p.year,
          month: p.month,
          totalIncome: inc,
          totalExpense: exp,
          netCashflow: inc - exp,
        ),
      );
    }
    return points;
  }

  @override
  Future<List<CategoryBreakdownItem>> fetchCategoryBreakdown(
    MonthPeriod period,
    CategoryType type,
  ) async {
    final targetType = type == CategoryType.income
        ? TransactionType.income
        : TransactionType.expense;
    final grouped = <String, List<TransactionItem>>{};
    double grandTotal = 0;

    for (final t in transactions) {
      final dt = t.transactionDate.toLocal();
      if (t.type == targetType &&
          dt.year == period.year &&
          dt.month == period.month &&
          t.categoryId != null) {
        grouped.putIfAbsent(t.categoryId!, () => []).add(t);
        grandTotal += t.amount;
      }
    }

    final result = grouped.entries.map((entry) {
      final cat = categories.firstWhere((c) => c.id == entry.key);
      final total = entry.value.fold<double>(0, (sum, t) => sum + t.amount);
      final pct = grandTotal > 0 ? (total / grandTotal) * 100 : 0.0;
      return CategoryBreakdownItem(
        categoryId: cat.id,
        categoryName: cat.name,
        iconName: cat.iconName,
        colorHex: cat.colorHex,
        totalAmount: total,
        transactionCount: entry.value.length,
        percentage: pct,
      );
    }).toList();

    result.sort((a, b) => b.totalAmount.compareTo(a.totalAmount));
    return result;
  }
}
