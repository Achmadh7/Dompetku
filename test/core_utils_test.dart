import 'package:dompetku/core/config/firebase_config.dart';
import 'package:dompetku/core/utils/currency_formatter.dart';
import 'package:dompetku/core/utils/date_formatter.dart';
import 'package:dompetku/core/utils/icon_color_mapper.dart';
import 'package:dompetku/core/utils/json_parsers.dart';
import 'package:dompetku/features/analytics/domain/analytics_aggregator.dart';
import 'package:dompetku/features/analytics/domain/monthly_analytics.dart';
import 'package:dompetku/features/settings/domain/category.dart';
import 'package:dompetku/features/transactions/domain/transaction_item.dart';
import 'package:dompetku/features/wallets/domain/wallet.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('id_ID');
  });

  group('CurrencyFormatter', () {
    test('formats IDR with thousand dots and optional signs', () {
      expect(CurrencyFormatter.format(150000), 'Rp 150.000');
      expect(
        CurrencyFormatter.format(2500000, showPlusSign: true),
        '+Rp 2.500.000',
      );
      expect(CurrencyFormatter.format(-75000), '-Rp 75.000');
      expect(CurrencyFormatter.format(0, showPlusSign: true), 'Rp 0');
    });

    test('formats compact amounts for chart ticks', () {
      expect(CurrencyFormatter.formatCompact(1500000), '1,5 jt');
      expect(CurrencyFormatter.formatCompact(500000), '500 rb');
      expect(CurrencyFormatter.formatCompact(2000000000), '2 M');
    });

    test('parses formatted input strings back to double', () {
      expect(CurrencyFormatter.parseInput('150.000'), 150000);
      expect(CurrencyFormatter.parseInput('Rp 2.500.000'), 2500000);
      expect(CurrencyFormatter.parseInput(''), isNull);
    });
  });

  group('MonthPeriod & DateFormatter', () {
    test('handles year boundaries on previous and next month', () {
      const jan = MonthPeriod(year: 2026, month: 1);
      expect(jan.previous, const MonthPeriod(year: 2025, month: 12));
      expect(jan.next, const MonthPeriod(year: 2026, month: 2));

      const dec = MonthPeriod(year: 2026, month: 12);
      expect(dec.next, const MonthPeriod(year: 2027, month: 1));
      expect(dec.label, 'Desember 2026');
      expect(dec.shortLabel, 'Des');
    });

    test('formats relative date group headers in Indonesian', () {
      final ref = DateTime(2026, 12, 4, 15, 30);
      expect(
        DateFormatter.groupHeader(DateTime(2026, 12, 4, 9, 0), relativeTo: ref),
        'Hari ini',
      );
      expect(
        DateFormatter.groupHeader(
          DateTime(2026, 12, 3, 21, 0),
          relativeTo: ref,
        ),
        'Kemarin',
      );
    });
  });

  group('Domain models & JSON parsing', () {
    test('deserializes Wallet and Category safely', () {
      final wallet = Wallet.fromJson({
        'id': 'w1',
        'user_id': 'u1',
        'name': 'BCA Utama',
        'type': 'bank',
        'initial_balance': '1000000.00',
        'current_balance': 850000,
        'color_hex': '#0284C7',
        'icon_name': 'account_balance',
        'sort_order': 1,
        'is_archived': false,
      });
      expect(wallet.type, WalletType.bank);
      expect(wallet.initialBalance, 1000000);
      expect(wallet.currentBalance, 850000);

      final category = Category.fromJson({
        'id': 'c1',
        'user_id': 'u1',
        'name': 'Makan & Minum',
        'type': 'expense',
        'icon_name': 'restaurant',
        'color_hex': '#EA580C',
        'sort_order': 1,
        'is_default': true,
        'is_archived': false,
      });
      expect(category.type, CategoryType.expense);
      expect(category.isDefault, isTrue);
    });

    test('deserializes transfer TransactionItem with joined wallet names', () {
      final tx = TransactionItem.fromJson({
        'id': 't1',
        'user_id': 'u1',
        'wallet_id': 'w1',
        'destination_wallet_id': 'w2',
        'category_id': null,
        'type': 'transfer',
        'amount': '250000.00',
        'transaction_date': '2026-12-04T10:00:00Z',
        'note': 'Top up',
        'wallet': {'name': 'BCA'},
        'destination_wallet': {'name': 'GoPay'},
        'category': null,
      });

      expect(tx.type, TransactionType.transfer);
      expect(tx.displayTitle, 'BCA ke GoPay');
      expect(tx.amount, 250000);
    });

    test('MonthlySummary computes delta percentage and guards zero baseline', () {
      const noPrev = MonthlySummary(
        year: 2026,
        month: 12,
        totalIncome: 5000000,
        totalExpense: 2000000,
        netCashflow: 3000000,
        prevMonthIncome: 0,
        prevMonthExpense: 0,
        totalWalletBalance: 3000000,
      );
      expect(noPrev.incomeChangePercent, isNull);
      expect(noPrev.expenseChangePercent, isNull);

      const withPrev = MonthlySummary(
        year: 2026,
        month: 12,
        totalIncome: 6000000,
        totalExpense: 1500000,
        netCashflow: 4500000,
        prevMonthIncome: 5000000,
        prevMonthExpense: 2000000,
        totalWalletBalance: 4500000,
      );
      expect(withPrev.incomeChangePercent, closeTo(20.0, 0.01));
      expect(withPrev.expenseChangePercent, closeTo(-25.0, 0.01));
    });
  });

  group('Formatters, mappers, and parsers', () {
    test('RupiahInputFormatter inserts thousand dots and strips non-digits', () {
      final formatter = RupiahInputFormatter();
      final formatted = formatter.formatEditUpdate(
        TextEditingValue.empty,
        const TextEditingValue(text: '1250000'),
      );
      expect(formatted.text, '1.250.000');

      final empty = formatter.formatEditUpdate(
        formatted,
        const TextEditingValue(text: 'abc'),
      );
      expect(empty.text, '');
    });

    test('IconColorMapper and json_parsers handle valid and fallback values', () {
      expect(
        IconColorMapper.colorFromHex('#059669'),
        const Color(0xFF059669),
      );
      expect(
        IconColorMapper.colorFromHex('bad-hex'),
        const Color(0xFF0F766E),
      );
      expect(
        IconColorMapper.iconFromName('restaurant'),
        Icons.restaurant_outlined,
      );
      expect(
        IconColorMapper.iconFromName('unknown_icon'),
        Icons.category_outlined,
      );

      expect(parseJsonDouble('1250.5'), 1250.5);
      expect(parseJsonDouble('invalid'), 0);
      expect(parseJsonDate('2026-12-05T00:00:00Z')?.year, 2026);
      expect(parseJsonDate(123), isNull);
    });

    test('TransactionItem displayTitle handles expense and fallback labels', () {
      final expense = TransactionItem(
        id: 't2',
        userId: 'u1',
        walletId: 'w1',
        type: TransactionType.expense,
        amount: 25000,
        transactionDate: DateTime(2026, 12, 5),
        categoryName: 'Makan & Minum',
      );
      expect(expense.displayTitle, 'Makan & Minum');

      final fallbackTransfer = TransactionItem(
        id: 't3',
        userId: 'u1',
        walletId: 'w1',
        destinationWalletId: 'w2',
        type: TransactionType.transfer,
        amount: 50000,
        transactionDate: DateTime(2026, 12, 5),
      );
      expect(fallbackTransfer.displayTitle, 'Dompet ke Tujuan');
      expect(
        FirebaseConfig.resolveWebAuthDomain('dompetku-12ce8.web.app'),
        'dompetku-12ce8.web.app',
      );
      expect(
        FirebaseConfig.resolveWebAuthDomain('localhost'),
        'dompetku-12ce8.firebaseapp.com',
      );
    });
  });

  group('AnalyticsAggregator', () {
    test('computes monthly summary, cashflow trend, and category breakdown', () {
      const wallets = [
        Wallet(
          id: 'w1',
          userId: 'u1',
          name: 'Tunai',
          type: WalletType.cash,
          initialBalance: 500000,
          currentBalance: 1400000,
          colorHex: '#0F766E',
          iconName: 'payments',
          sortOrder: 1,
          isArchived: false,
        ),
        Wallet(
          id: 'w2',
          userId: 'u1',
          name: 'Lama',
          type: WalletType.bank,
          initialBalance: 900000,
          currentBalance: 900000,
          colorHex: '#0284C7',
          iconName: 'account_balance',
          sortOrder: 2,
          isArchived: true,
        ),
      ];
      const categories = [
        Category(
          id: 'c1',
          userId: 'u1',
          name: 'Makan',
          type: CategoryType.expense,
          iconName: 'restaurant',
          colorHex: '#EA580C',
          sortOrder: 1,
          isDefault: true,
          isArchived: false,
        ),
      ];
      final transactions = [
        TransactionItem(
          id: 't1',
          userId: 'u1',
          walletId: 'w1',
          categoryId: 'c1',
          type: TransactionType.expense,
          amount: 100000,
          transactionDate: DateTime(2026, 12, 5),
        ),
        TransactionItem(
          id: 't2',
          userId: 'u1',
          walletId: 'w1',
          destinationWalletId: 'w2',
          type: TransactionType.transfer,
          amount: 300000,
          transactionDate: DateTime(2026, 12, 5),
        ),
        TransactionItem(
          id: 't3',
          userId: 'u1',
          walletId: 'w1',
          categoryId: 'c1',
          type: TransactionType.expense,
          amount: 200000,
          transactionDate: DateTime(2026, 11, 10),
        ),
      ];

      const dec = MonthPeriod(year: 2026, month: 12);
      final summary = AnalyticsAggregator.computeMonthlySummary(
        period: dec,
        wallets: wallets,
        transactions: transactions,
      );
      expect(summary.totalIncome, 0);
      expect(summary.totalExpense, 100000);
      expect(summary.prevMonthExpense, 200000);
      expect(summary.totalWalletBalance, 1400000);

      final trend = AnalyticsAggregator.computeCashflowTrend(
        endPeriod: dec,
        transactions: transactions,
        months: 2,
      );
      expect(trend.length, 2);
      expect(trend.first.month, 11);
      expect(trend.first.totalExpense, 200000);
      expect(trend.last.month, 12);
      expect(trend.last.totalExpense, 100000);

      final breakdown = AnalyticsAggregator.computeCategoryBreakdown(
        period: dec,
        type: CategoryType.expense,
        categories: categories,
        transactions: transactions,
      );
      expect(breakdown.length, 1);
      expect(breakdown.first.categoryName, 'Makan');
      expect(breakdown.first.percentage, closeTo(100, 0.01));
    });
  });
}
