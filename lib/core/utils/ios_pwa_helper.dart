import 'package:flutter/foundation.dart';

import 'ios_pwa_helper_stub.dart'
    if (dart.library.js_interop) 'ios_pwa_helper_web.dart'
    as impl;

@immutable
class IosPwaStatus {
  const IosPwaStatus({required this.isIosSafari, required this.isStandalone});

  final bool isIosSafari;
  final bool isStandalone;

  bool get shouldShowInstallPrompt => isIosSafari && !isStandalone;
}

class IosPwaHelper {
  const IosPwaHelper._();

  static IosPwaStatus detect() => impl.detectIosPwaStatus();
}
