import 'package:flutter/foundation.dart';

import '../../../core/utils/json_parsers.dart';

enum WalletType {
  cash('cash', 'Tunai'),
  bank('bank', 'Bank'),
  ewallet('ewallet', 'E-Wallet'),
  savings('savings', 'Tabungan'),
  other('other', 'Lainnya');

  const WalletType(this.dbValue, this.label);

  final String dbValue;
  final String label;

  static WalletType fromDb(String? value) {
    return WalletType.values.firstWhere(
      (item) => item.dbValue == value,
      orElse: () => WalletType.other,
    );
  }
}

@immutable
class Wallet {
  const Wallet({
    required this.id,
    required this.userId,
    required this.name,
    required this.type,
    required this.initialBalance,
    required this.currentBalance,
    required this.colorHex,
    required this.iconName,
    required this.sortOrder,
    required this.isArchived,
    this.createdAt,
    this.updatedAt,
  });

  factory Wallet.fromJson(Map<String, dynamic> json) {
    return Wallet(
      id: json['id'] as String,
      userId: json['user_id'] as String,
      name: json['name'] as String,
      type: WalletType.fromDb(json['type'] as String?),
      initialBalance: parseJsonDouble(json['initial_balance']),
      currentBalance: parseJsonDouble(json['current_balance']),
      colorHex: (json['color_hex'] as String?) ?? '#0F766E',
      iconName: (json['icon_name'] as String?) ?? 'account_balance_wallet',
      sortOrder: (json['sort_order'] as num?)?.toInt() ?? 0,
      isArchived: (json['is_archived'] as bool?) ?? false,
      createdAt: parseJsonDate(json['created_at']),
      updatedAt: parseJsonDate(json['updated_at']),
    );
  }

  final String id;
  final String userId;
  final String name;
  final WalletType type;
  final double initialBalance;
  final double currentBalance;
  final String colorHex;
  final String iconName;
  final int sortOrder;
  final bool isArchived;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  Wallet copyWith({
    String? name,
    WalletType? type,
    double? initialBalance,
    double? currentBalance,
    String? colorHex,
    String? iconName,
    int? sortOrder,
    bool? isArchived,
  }) {
    return Wallet(
      id: id,
      userId: userId,
      name: name ?? this.name,
      type: type ?? this.type,
      initialBalance: initialBalance ?? this.initialBalance,
      currentBalance: currentBalance ?? this.currentBalance,
      colorHex: colorHex ?? this.colorHex,
      iconName: iconName ?? this.iconName,
      sortOrder: sortOrder ?? this.sortOrder,
      isArchived: isArchived ?? this.isArchived,
      createdAt: createdAt,
      updatedAt: updatedAt,
    );
  }
}
