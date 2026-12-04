import 'package:dompetku/core/utils/currency_formatter.dart';
import 'package:dompetku/core/utils/date_formatter.dart';
import 'package:dompetku/features/analytics/domain/monthly_analytics.dart';
import 'package:dompetku/features/settings/domain/category.dart';
import 'package:dompetku/features/transactions/domain/transaction_item.dart';
import 'package:dompetku/features/wallets/domain/wallet.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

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

  group('Domain models & Supabase JSON', () {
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
}
