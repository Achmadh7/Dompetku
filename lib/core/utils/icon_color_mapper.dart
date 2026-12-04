import 'package:material_ui/material_ui.dart';

class IconOption {
  const IconOption(this.name, this.icon, this.label);

  final String name;
  final IconData icon;
  final String label;
}

class IconColorMapper {
  const IconColorMapper._();

  static const List<IconOption> walletIcons = [
    IconOption('payments', Icons.payments_outlined, 'Tunai'),
    IconOption('account_balance', Icons.account_balance_outlined, 'Bank'),
    IconOption('smartphone', Icons.smartphone_outlined, 'E-Wallet'),
    IconOption('savings', Icons.savings_outlined, 'Tabungan'),
    IconOption(
      'account_balance_wallet',
      Icons.account_balance_wallet_outlined,
      'Dompet',
    ),
    IconOption('credit_card', Icons.credit_card_outlined, 'Kartu'),
  ];

  static const List<IconOption> categoryIcons = [
    IconOption('restaurant', Icons.restaurant_outlined, 'Makan'),
    IconOption('directions_car', Icons.directions_car_outlined, 'Transportasi'),
    IconOption('shopping_bag', Icons.shopping_bag_outlined, 'Belanja'),
    IconOption('receipt_long', Icons.receipt_long_outlined, 'Tagihan'),
    IconOption('medical_services', Icons.medical_services_outlined, 'Kesehatan'),
    IconOption('movie', Icons.movie_outlined, 'Hiburan'),
    IconOption('work', Icons.work_outlined, 'Gaji'),
    IconOption('card_giftcard', Icons.card_giftcard_outlined, 'Bonus'),
    IconOption('storefront', Icons.storefront_outlined, 'Bisnis'),
    IconOption('trending_up', Icons.trending_up_outlined, 'Investasi'),
    IconOption('redeem', Icons.redeem_outlined, 'Hadiah'),
    IconOption('home', Icons.home_outlined, 'Rumah'),
    IconOption('school', Icons.school_outlined, 'Pendidikan'),
    IconOption('coffee', Icons.coffee_outlined, 'Kopi'),
    IconOption('bolt', Icons.bolt_outlined, 'Listrik'),
    IconOption('flight', Icons.flight_outlined, 'Perjalanan'),
    IconOption('more_horiz', Icons.more_horiz_outlined, 'Lainnya'),
    IconOption('category', Icons.category_outlined, 'Umum'),
  ];

  static const List<String> colorHexPalette = [
    '#0F766E',
    '#0284C7',
    '#059669',
    '#D97706',
    '#EA580C',
    '#DC2626',
    '#DB2777',
    '#7C3AED',
    '#475569',
  ];

  static IconData iconFromName(String name) {
    for (final option in walletIcons) {
      if (option.name == name) return option.icon;
    }
    for (final option in categoryIcons) {
      if (option.name == name) return option.icon;
    }
    return Icons.category_outlined;
  }

  static Color colorFromHex(
    String hex, {
    Color fallback = const Color(0xFF0F766E),
  }) {
    final normalized = hex.trim().replaceFirst('#', '');
    if (normalized.length != 6) return fallback;
    final parsed = int.tryParse('FF$normalized', radix: 16);
    if (parsed == null) return fallback;
    return Color(parsed);
  }
}
