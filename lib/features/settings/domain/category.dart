import 'package:flutter/foundation.dart';

enum CategoryType {
  expense('expense', 'Pengeluaran'),
  income('income', 'Pemasukan');

  const CategoryType(this.dbValue, this.label);

  final String dbValue;
  final String label;

  static CategoryType fromDb(String? value) {
    return CategoryType.values.firstWhere(
      (item) => item.dbValue == value,
      orElse: () => CategoryType.expense,
    );
  }
}

@immutable
class Category {
  const Category({
    required this.id,
    required this.userId,
    required this.name,
    required this.type,
    required this.iconName,
    required this.colorHex,
    required this.sortOrder,
    required this.isDefault,
    required this.isArchived,
  });

  factory Category.fromJson(Map<String, dynamic> json) {
    return Category(
      id: json['id'] as String,
      userId: json['user_id'] as String,
      name: json['name'] as String,
      type: CategoryType.fromDb(json['type'] as String?),
      iconName: (json['icon_name'] as String?) ?? 'category',
      colorHex: (json['color_hex'] as String?) ?? '#475569',
      sortOrder: (json['sort_order'] as num?)?.toInt() ?? 0,
      isDefault: (json['is_default'] as bool?) ?? false,
      isArchived: (json['is_archived'] as bool?) ?? false,
    );
  }

  final String id;
  final String userId;
  final String name;
  final CategoryType type;
  final String iconName;
  final String colorHex;
  final int sortOrder;
  final bool isDefault;
  final bool isArchived;

  Category copyWith({
    String? name,
    CategoryType? type,
    String? iconName,
    String? colorHex,
    int? sortOrder,
    bool? isArchived,
  }) {
    return Category(
      id: id,
      userId: userId,
      name: name ?? this.name,
      type: type ?? this.type,
      iconName: iconName ?? this.iconName,
      colorHex: colorHex ?? this.colorHex,
      sortOrder: sortOrder ?? this.sortOrder,
      isDefault: isDefault,
      isArchived: isArchived ?? this.isArchived,
    );
  }
}
