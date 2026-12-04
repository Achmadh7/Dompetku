import '../../../core/utils/date_formatter.dart';
import '../../settings/domain/category.dart';
import '../../transactions/domain/transaction_item.dart';
import '../../wallets/domain/wallet.dart';
import 'monthly_analytics.dart';

class AnalyticsAggregator {
  const AnalyticsAggregator._();

  static MonthlySummary computeMonthlySummary({
    required MonthPeriod period,
    required List<Wallet> wallets,
    required List<TransactionItem> transactions,
  }) {
    double sumType(MonthPeriod p, TransactionType type) {
      return transactions
          .where((t) {
            final dt = t.transactionDate.toLocal();
            return t.type == type && dt.year == p.year && dt.month == p.month;
          })
          .fold<double>(0, (sum, t) => sum + t.amount);
    }

    final income = sumType(period, TransactionType.income);
    final expense = sumType(period, TransactionType.expense);
    final prevIncome = sumType(period.previous, TransactionType.income);
    final prevExpense = sumType(period.previous, TransactionType.expense);
    final totalBalance = wallets
        .where((w) => !w.isArchived)
        .fold<double>(0, (sum, w) => sum + w.currentBalance);

    return MonthlySummary(
      year: period.year,
      month: period.month,
      totalIncome: income,
      totalExpense: expense,
      netCashflow: income - expense,
      prevMonthIncome: prevIncome,
      prevMonthExpense: prevExpense,
      totalWalletBalance: totalBalance,
    );
  }

  static List<MonthlyCashflowPoint> computeCashflowTrend({
    required MonthPeriod endPeriod,
    required List<TransactionItem> transactions,
    int months = 6,
  }) {
    final reversedPeriods = <MonthPeriod>[];
    var cursor = endPeriod;
    for (int i = 0; i < months; i++) {
      reversedPeriods.add(cursor);
      cursor = cursor.previous;
    }

    final points = <MonthlyCashflowPoint>[];
    for (final p in reversedPeriods.reversed) {
      double income = 0;
      double expense = 0;
      for (final t in transactions) {
        final dt = t.transactionDate.toLocal();
        if (dt.year == p.year && dt.month == p.month) {
          if (t.type == TransactionType.income) income += t.amount;
          if (t.type == TransactionType.expense) expense += t.amount;
        }
      }
      points.add(
        MonthlyCashflowPoint(
          year: p.year,
          month: p.month,
          totalIncome: income,
          totalExpense: expense,
          netCashflow: income - expense,
        ),
      );
    }
    return points;
  }

  static List<CategoryBreakdownItem> computeCategoryBreakdown({
    required MonthPeriod period,
    required CategoryType type,
    required List<Category> categories,
    required List<TransactionItem> transactions,
  }) {
    final targetType = type == CategoryType.income
        ? TransactionType.income
        : TransactionType.expense;
    final categoryById = {for (final c in categories) c.id: c};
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
      final cat = categoryById[entry.key];
      final total = entry.value.fold<double>(0, (sum, t) => sum + t.amount);
      final pct = grandTotal > 0 ? (total / grandTotal) * 100 : 0.0;
      return CategoryBreakdownItem(
        categoryId: entry.key,
        categoryName: cat?.name ?? entry.value.first.categoryName ?? 'Lainnya',
        iconName: cat?.iconName ?? 'category',
        colorHex: cat?.colorHex ?? '#475569',
        totalAmount: total,
        transactionCount: entry.value.length,
        percentage: pct,
      );
    }).toList();

    result.sort((a, b) => b.totalAmount.compareTo(a.totalAmount));
    return result;
  }
}
