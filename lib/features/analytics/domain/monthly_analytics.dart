import 'package:flutter/foundation.dart';

import '../../../core/utils/json_parsers.dart';

@immutable
class MonthlySummary {
  const MonthlySummary({
    required this.year,
    required this.month,
    required this.totalIncome,
    required this.totalExpense,
    required this.netCashflow,
    required this.prevMonthIncome,
    required this.prevMonthExpense,
    required this.totalWalletBalance,
  });

  factory MonthlySummary.fromJson(Map<String, dynamic> json) {
    return MonthlySummary(
      year: (json['year'] as num).toInt(),
      month: (json['month'] as num).toInt(),
      totalIncome: parseJsonDouble(json['total_income']),
      totalExpense: parseJsonDouble(json['total_expense']),
      netCashflow: parseJsonDouble(json['net_cashflow']),
      prevMonthIncome: parseJsonDouble(json['prev_month_income']),
      prevMonthExpense: parseJsonDouble(json['prev_month_expense']),
      totalWalletBalance: parseJsonDouble(json['total_wallet_balance']),
    );
  }

  final int year;
  final int month;
  final double totalIncome;
  final double totalExpense;
  final double netCashflow;
  final double prevMonthIncome;
  final double prevMonthExpense;
  final double totalWalletBalance;

  double? get expenseChangePercent {
    if (prevMonthExpense <= 0) return null;
    return ((totalExpense - prevMonthExpense) / prevMonthExpense) * 100;
  }

  double? get incomeChangePercent {
    if (prevMonthIncome <= 0) return null;
    return ((totalIncome - prevMonthIncome) / prevMonthIncome) * 100;
  }
}

@immutable
class MonthlyCashflowPoint {
  const MonthlyCashflowPoint({
    required this.year,
    required this.month,
    required this.totalIncome,
    required this.totalExpense,
    required this.netCashflow,
  });

  factory MonthlyCashflowPoint.fromJson(Map<String, dynamic> json) {
    return MonthlyCashflowPoint(
      year: (json['year'] as num).toInt(),
      month: (json['month'] as num).toInt(),
      totalIncome: parseJsonDouble(json['total_income']),
      totalExpense: parseJsonDouble(json['total_expense']),
      netCashflow: parseJsonDouble(json['net_cashflow']),
    );
  }

  final int year;
  final int month;
  final double totalIncome;
  final double totalExpense;
  final double netCashflow;
}

@immutable
class CategoryBreakdownItem {
  const CategoryBreakdownItem({
    required this.categoryId,
    required this.categoryName,
    required this.iconName,
    required this.colorHex,
    required this.totalAmount,
    required this.transactionCount,
    required this.percentage,
  });

  factory CategoryBreakdownItem.fromJson(Map<String, dynamic> json) {
    return CategoryBreakdownItem(
      categoryId: json['category_id'] as String,
      categoryName: json['category_name'] as String,
      iconName: (json['icon_name'] as String?) ?? 'category',
      colorHex: (json['color_hex'] as String?) ?? '#475569',
      totalAmount: parseJsonDouble(json['total_amount']),
      transactionCount: (json['transaction_count'] as num?)?.toInt() ?? 0,
      percentage: parseJsonDouble(json['percentage']),
    );
  }

  final String categoryId;
  final String categoryName;
  final String iconName;
  final String colorHex;
  final double totalAmount;
  final int transactionCount;
  final double percentage;
}
