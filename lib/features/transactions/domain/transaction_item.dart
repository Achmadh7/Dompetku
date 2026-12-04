import 'package:flutter/foundation.dart';

import '../../../core/utils/json_parsers.dart';

enum TransactionType {
  expense('expense', 'Pengeluaran'),
  income('income', 'Pemasukan'),
  transfer('transfer', 'Transfer');

  const TransactionType(this.dbValue, this.label);

  final String dbValue;
  final String label;

  static TransactionType fromDb(String? value) {
    return TransactionType.values.firstWhere(
      (item) => item.dbValue == value,
      orElse: () => TransactionType.expense,
    );
  }
}

@immutable
class TransactionItem {
  const TransactionItem({
    required this.id,
    required this.userId,
    required this.walletId,
    required this.type,
    required this.amount,
    required this.transactionDate,
    this.destinationWalletId,
    this.categoryId,
    this.note,
    this.walletName,
    this.destinationWalletName,
    this.categoryName,
    this.categoryIconName,
    this.categoryColorHex,
  });

  factory TransactionItem.fromJson(Map<String, dynamic> json) {
    final walletMap = json['wallet'] as Map<String, dynamic>?;
    final destMap = json['destination_wallet'] as Map<String, dynamic>?;
    final categoryMap = json['category'] as Map<String, dynamic>?;

    return TransactionItem(
      id: json['id'] as String,
      userId: json['user_id'] as String,
      walletId: json['wallet_id'] as String,
      destinationWalletId: json['destination_wallet_id'] as String?,
      categoryId: json['category_id'] as String?,
      type: TransactionType.fromDb(json['type'] as String?),
      amount: parseJsonDouble(json['amount']),
      transactionDate: parseJsonDate(json['transaction_date']) ?? DateTime.now(),
      note: json['note'] as String?,
      walletName: walletMap?['name'] as String?,
      destinationWalletName: destMap?['name'] as String?,
      categoryName: categoryMap?['name'] as String?,
      categoryIconName: categoryMap?['icon_name'] as String?,
      categoryColorHex: categoryMap?['color_hex'] as String?,
    );
  }

  final String id;
  final String userId;
  final String walletId;
  final String? destinationWalletId;
  final String? categoryId;
  final TransactionType type;
  final double amount;
  final DateTime transactionDate;
  final String? note;
  final String? walletName;
  final String? destinationWalletName;
  final String? categoryName;
  final String? categoryIconName;
  final String? categoryColorHex;

  String get displayTitle {
    if (type == TransactionType.transfer) {
      final from = walletName ?? 'Dompet';
      final to = destinationWalletName ?? 'Tujuan';
      return '$from ke $to';
    }
    return categoryName ?? type.label;
  }
}
