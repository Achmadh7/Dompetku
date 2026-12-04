import 'package:flutter/services.dart';
import 'package:intl/intl.dart';

class CurrencyFormatter {
  const CurrencyFormatter._();

  static final NumberFormat _intFormat = NumberFormat('#,##0', 'id_ID');
  static final NumberFormat _decimalFormat = NumberFormat('#,##0.##', 'id_ID');

  static String format(
    double amount, {
    bool withPrefix = true,
    bool showPlusSign = false,
  }) {
    final isNegative = amount < 0;
    final absVal = amount.abs();
    final isWhole = (absVal - absVal.truncateToDouble()).abs() < 0.005;
    final formatted = isWhole
        ? _intFormat.format(absVal.round())
        : _decimalFormat.format(absVal);

    final prefix = withPrefix ? 'Rp ' : '';
    if (isNegative) return '-$prefix$formatted';
    if (showPlusSign && absVal > 0) return '+$prefix$formatted';
    return '$prefix$formatted';
  }

  static String formatCompact(double amount) {
    final absVal = amount.abs();
    final sign = amount < 0 ? '-' : '';
    if (absVal >= 1000000000) {
      return '$sign${_decimalFormat.format(absVal / 1000000000)} M';
    }
    if (absVal >= 1000000) {
      return '$sign${_decimalFormat.format(absVal / 1000000)} jt';
    }
    if (absVal >= 1000) {
      return '$sign${_decimalFormat.format(absVal / 1000)} rb';
    }
    return '$sign${absVal.toStringAsFixed(0)}';
  }

  static double? parseInput(String raw) {
    final cleaned = raw.replaceAll('Rp', '').replaceAll(' ', '').trim();
    if (cleaned.isEmpty) return null;
    final normalized = cleaned.replaceAll('.', '').replaceAll(',', '.');
    return double.tryParse(normalized);
  }
}

/// Formats Indonesian thousand separators live while typing nominal amounts.
class RupiahInputFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final digits = newValue.text.replaceAll(RegExp(r'[^0-9]'), '');
    if (digits.isEmpty) {
      return const TextEditingValue(
        text: '',
        selection: TextSelection.collapsed(offset: 0),
      );
    }

    final parsed = int.tryParse(digits);
    if (parsed == null) return oldValue;

    final formatted = CurrencyFormatter.format(
      parsed.toDouble(),
      withPrefix: false,
    );
    return TextEditingValue(
      text: formatted,
      selection: TextSelection.collapsed(offset: formatted.length),
    );
  }
}
