import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

class FirebaseConfig {
  const FirebaseConfig._();

  static const String projectId = 'dompetku-12ce8';
  static const String defaultAuthDomain = 'dompetku-12ce8.firebaseapp.com';
  static const String hostingDomain = 'dompetku-12ce8.web.app';
  static const String googleWebClientId =
      '559470633531-ugc727cnemk948ec2kesqlf9fj1b9570.apps.googleusercontent.com';

  static String resolveWebAuthDomain(String host) {
    if (host == hostingDomain || host == defaultAuthDomain) {
      return host;
    }
    return defaultAuthDomain;
  }

  static bool get isConfigured {
    try {
      return currentPlatform.apiKey.isNotEmpty &&
          currentPlatform.projectId.isNotEmpty;
    } on UnsupportedError {
      return false;
    }
  }

  static FirebaseOptions get web => FirebaseOptions(
    apiKey: 'AIzaSyAo3LXvppG8J4yfm4FyGJed1giUwQIe2qI',
    appId: '1:559470633531:web:a6363e9aabdc03cb3a321e',
    messagingSenderId: '559470633531',
    projectId: projectId,
    // Keep authDomain same-origin on Firebase Hosting so iOS Safari PWA redirects avoid ITP blocks.
    authDomain: kIsWeb
        ? resolveWebAuthDomain(Uri.base.host)
        : defaultAuthDomain,
    storageBucket: 'dompetku-12ce8.firebasestorage.app',
    measurementId: 'G-G7XQ0BHDCV',
  );

  static const FirebaseOptions android = FirebaseOptions(
    apiKey: 'AIzaSyDp49kgcJFxIsPZy51Yo0fnl90qp6NGDTI',
    appId: '1:559470633531:android:d2a7e54e84a7a72e3a321e',
    messagingSenderId: '559470633531',
    projectId: projectId,
    storageBucket: 'dompetku-12ce8.firebasestorage.app',
  );

  static FirebaseOptions get currentPlatform {
    if (kIsWeb) return web;
    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        return android;
      default:
        throw UnsupportedError(
          'FirebaseConfig hanya dikonfigurasi untuk Web dan Android.',
        );
    }
  }
}
