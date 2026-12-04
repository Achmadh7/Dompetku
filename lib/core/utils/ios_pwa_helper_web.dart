import 'dart:js_interop';
import 'dart:js_interop_unsafe';

import 'package:web/web.dart' as web;

import 'ios_pwa_helper.dart';

IosPwaStatus detectIosPwaStatus() {
  try {
    final navigator = web.window.navigator;
    final ua = navigator.userAgent.toLowerCase();
    final isIos =
        ua.contains('iphone') || ua.contains('ipad') || ua.contains('ipod');

    // iPadOS desktop-mode reports Macintosh with touch points.
    final isIpadDesktopUa =
        ua.contains('macintosh') && navigator.maxTouchPoints > 1;
    final isAppleMobile = isIos || isIpadDesktopUa;

    final isSafari =
        ua.contains('safari') &&
        !ua.contains('crios') &&
        !ua.contains('fxios') &&
        !ua.contains('edgios');

    final standaloneMatch = web.window
        .matchMedia('(display-mode: standalone)')
        .matches;
    final navigatorStandalone =
        (navigator as JSObject)['standalone'].dartify() == true;

    return IosPwaStatus(
      isIosSafari: isAppleMobile && isSafari,
      isStandalone: standaloneMatch || navigatorStandalone,
    );
  } catch (_) {
    return const IosPwaStatus(isIosSafari: false, isStandalone: false);
  }
}
