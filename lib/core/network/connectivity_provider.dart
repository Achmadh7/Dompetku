import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final connectivityStreamProvider = StreamProvider<bool>((ref) async* {
  final connectivity = Connectivity();
  try {
    final initial = await connectivity.checkConnectivity();
    yield _hasConnection(initial);
    await for (final results in connectivity.onConnectivityChanged) {
      yield _hasConnection(results);
    }
  } catch (_) {
    // Fallback to online if platform plugin is unavailable (e.g., headless tests).
    yield true;
  }
});

final isOnlineProvider = Provider<bool>((ref) {
  return ref.watch(connectivityStreamProvider).maybeWhen(
    data: (online) => online,
    orElse: () => true,
  );
});

bool _hasConnection(List<ConnectivityResult> results) {
  if (results.isEmpty) return false;
  return results.any((item) => item != ConnectivityResult.none);
}
