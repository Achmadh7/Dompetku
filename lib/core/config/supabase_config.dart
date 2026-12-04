import 'package:flutter/foundation.dart';

class SupabaseConfig {
  const SupabaseConfig._();

  static const String url = String.fromEnvironment('SUPABASE_URL');
  static const String anonKey = String.fromEnvironment('SUPABASE_ANON_KEY');

  static bool get isConfigured {
    final trimmedUrl = url.trim();
    final trimmedKey = anonKey.trim();
    final hasValidScheme =
        trimmedUrl.startsWith('https://') || trimmedUrl.startsWith('http://');
    return hasValidScheme && trimmedKey.isNotEmpty;
  }

  /// On Web/PWA, keeping the redirect on the exact origin prevents iOS Safari
  /// standalone sessions from stranding inside a separate browser context.
  static String get oauthRedirectUrl {
    if (kIsWeb) {
      return Uri.base.origin;
    }
    return 'id.dompetku.app://login-callback';
  }
}
