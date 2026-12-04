import 'package:flutter/foundation.dart';
import 'package:intl/intl.dart';

@immutable
class MonthPeriod {
  const MonthPeriod({required this.year, required this.month});

  factory MonthPeriod.current() {
    final now = DateTime.now();
    return MonthPeriod(year: now.year, month: now.month);
  }

  final int year;
  final int month;

  static const List<String> _fullMonths = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];

  static const List<String> _shortMonths = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agt',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];

  MonthPeriod get previous {
    if (month == 1) {
      return MonthPeriod(year: year - 1, month: 12);
    }
    return MonthPeriod(year: year, month: month - 1);
  }

  MonthPeriod get next {
    if (month == 12) {
      return MonthPeriod(year: year + 1, month: 1);
    }
    return MonthPeriod(year: year, month: month + 1);
  }

  bool get isCurrentMonth {
    final now = DateTime.now();
    return year == now.year && month == now.month;
  }

  String get label => '${_fullMonths[month - 1]} $year';

  String get shortLabel => _shortMonths[month - 1];

  DateTime get startLocal => DateTime(year, month, 1);

  DateTime get endExclusiveLocal =>
      month == 12 ? DateTime(year + 1, 1, 1) : DateTime(year, month + 1, 1);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is MonthPeriod && year == other.year && month == other.month;

  @override
  int get hashCode => Object.hash(year, month);
}

class DateFormatter {
  const DateFormatter._();

  static const String defaultTimezone = 'Asia/Jakarta';
  static final DateFormat _fullDateFormat = DateFormat('EEEE, d MMM y', 'id_ID');
  static final DateFormat _shortDateFormat = DateFormat('d MMM y', 'id_ID');
  static final DateFormat _timeFormat = DateFormat('HH:mm', 'id_ID');

  static String groupHeader(DateTime dateTime, {DateTime? relativeTo}) {
    final local = dateTime.toLocal();
    final ref = (relativeTo ?? DateTime.now()).toLocal();
    final dayOnly = DateTime(local.year, local.month, local.day);
    final todayOnly = DateTime(ref.year, ref.month, ref.day);
    final yesterdayOnly = todayOnly.subtract(const Duration(days: 1));

    if (dayOnly == todayOnly) return 'Hari ini';
    if (dayOnly == yesterdayOnly) return 'Kemarin';
    return _fullDateFormat.format(local);
  }

  static String shortDate(DateTime dateTime) =>
      _shortDateFormat.format(dateTime.toLocal());

  static String time(DateTime dateTime) =>
      _timeFormat.format(dateTime.toLocal());
}
