import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';

import '../../features/analytics/domain/analytics_aggregator.dart';
import '../../features/analytics/domain/monthly_analytics.dart';
import '../../features/settings/domain/category.dart' as domain;
import '../../features/transactions/domain/transaction_item.dart';
import '../../features/wallets/domain/wallet.dart';
import '../config/firebase_config.dart';
import '../utils/date_formatter.dart';
import '../utils/ios_pwa_helper.dart';
import 'dompetku_repositories.dart';

const _starterCategories = [
  ('Makan & Minum', 'expense', 'restaurant', '#EA580C', 1),
  ('Transportasi', 'expense', 'directions_car', '#0284C7', 2),
  ('Belanja', 'expense', 'shopping_bag', '#DB2777', 3),
  ('Tagihan & Utilitas', 'expense', 'receipt_long', '#7C3AED', 4),
  ('Kesehatan', 'expense', 'medical_services', '#DC2626', 5),
  ('Hiburan', 'expense', 'movie', '#D97706', 6),
  ('Lainnya', 'expense', 'more_horiz', '#475569', 7),
  ('Gaji', 'income', 'work', '#059669', 1),
  ('Bonus & THR', 'income', 'card_giftcard', '#10B981', 2),
  ('Bisnis & Sampingan', 'income', 'storefront', '#0D9488', 3),
  ('Investasi', 'income', 'trending_up', '#2563EB', 4),
  ('Hadiah', 'income', 'redeem', '#EC4899', 5),
  ('Lainnya', 'income', 'more_horiz', '#475569', 6),
];

AppUserProfile? _mapUser(User? user) {
  if (user == null) return null;
  return AppUserProfile(
    id: user.uid,
    email: user.email,
    fullName: user.displayName,
    avatarUrl: user.photoURL,
  );
}

String _requireUserId(FirebaseAuth auth) {
  final userId = auth.currentUser?.uid;
  if (userId == null) {
    throw const DompetkuException(
      'Sesi login tidak ditemukan. Silakan masuk ulang.',
    );
  }
  return userId;
}

CollectionReference<Map<String, dynamic>> _walletsRef(
  FirebaseFirestore firestore,
  String userId,
) {
  return firestore.collection('users').doc(userId).collection('wallets');
}

CollectionReference<Map<String, dynamic>> _categoriesRef(
  FirebaseFirestore firestore,
  String userId,
) {
  return firestore.collection('users').doc(userId).collection('categories');
}

CollectionReference<Map<String, dynamic>> _transactionsRef(
  FirebaseFirestore firestore,
  String userId,
) {
  return firestore.collection('users').doc(userId).collection('transactions');
}

DateTime? _parseTimestamp(Object? raw) {
  if (raw is Timestamp) return raw.toDate();
  if (raw is DateTime) return raw;
  if (raw is String) return DateTime.tryParse(raw);
  return null;
}

Map<String, dynamic> _normalizeWalletData(
  DocumentSnapshot<Map<String, dynamic>> doc,
  String userId,
) {
  final data = Map<String, dynamic>.from(doc.data() ?? const {});
  data['id'] = doc.id;
  data['user_id'] ??= userId;
  data['created_at'] = _parseTimestamp(data['created_at']);
  data['updated_at'] = _parseTimestamp(data['updated_at']);
  return data;
}

Map<String, dynamic> _normalizeCategoryData(
  DocumentSnapshot<Map<String, dynamic>> doc,
  String userId,
) {
  final data = Map<String, dynamic>.from(doc.data() ?? const {});
  data['id'] = doc.id;
  data['user_id'] ??= userId;
  return data;
}

TransactionItem _mapTransactionDoc(
  DocumentSnapshot<Map<String, dynamic>> doc,
  String userId,
  Map<String, Wallet> walletById,
  Map<String, domain.Category> categoryById,
) {
  final data = doc.data() ?? const <String, dynamic>{};
  final walletId = data['wallet_id'] as String? ?? '';
  final destWalletId = data['destination_wallet_id'] as String?;
  final categoryId = data['category_id'] as String?;
  final wallet = walletById[walletId];
  final destWallet = destWalletId == null ? null : walletById[destWalletId];
  final category = categoryId == null ? null : categoryById[categoryId];

  return TransactionItem(
    id: doc.id,
    userId: (data['user_id'] as String?) ?? userId,
    walletId: walletId,
    destinationWalletId: destWalletId,
    categoryId: categoryId,
    type: TransactionType.fromDb(data['type'] as String?),
    amount: ((data['amount'] as num?) ?? 0).toDouble(),
    transactionDate:
        _parseTimestamp(data['transaction_date']) ?? DateTime.now(),
    note: data['note'] as String?,
    walletName: wallet?.name,
    destinationWalletName: destWallet?.name,
    categoryName: category?.name,
    categoryIconName: category?.iconName,
    categoryColorHex: category?.colorHex,
  );
}

DompetkuException _mapError(Object error) {
  if (error is DompetkuException) return error;
  if (error is TimeoutException) {
    return const DompetkuException(
      'Koneksi ke server melebihi batas waktu. Coba lagi.',
    );
  }
  if (error is GoogleSignInException) {
    return switch (error.code) {
      GoogleSignInExceptionCode.canceled => const DompetkuException(
        'Login Google dibatalkan.',
      ),
      GoogleSignInExceptionCode.interrupted => const DompetkuException(
        'Login Google terputus. Silakan coba lagi.',
      ),
      _ => DompetkuException(
        'Gagal login Google: ${error.description ?? error.code.name}',
      ),
    };
  }
  if (error is FirebaseAuthException) {
    return switch (error.code) {
      'popup-blocked' => const DompetkuException(
        'Popup login Google diblokir browser. Izinkan popup lalu coba lagi.',
      ),
      'popup-closed-by-user' || 'cancelled-popup-request' =>
        const DompetkuException('Login Google dibatalkan.'),
      'network-request-failed' => const DompetkuException(
        'Koneksi internet bermasalah saat menghubungi Firebase.',
      ),
      'user-disabled' => const DompetkuException(
        'Akun ini sedang dinonaktifkan.',
      ),
      'account-exists-with-different-credential' => const DompetkuException(
        'Email sudah terdaftar dengan metode masuk lain.',
      ),
      _ => DompetkuException(
        'Gagal autentikasi: ${error.message ?? error.code}',
      ),
    };
  }
  if (error is FirebaseException) {
    return switch (error.code) {
      'unavailable' || 'deadline-exceeded' => const DompetkuException(
        'Tidak dapat terhubung ke Firebase. Periksa koneksi internet Anda.',
      ),
      'permission-denied' => const DompetkuException(
        'Akses ditolak oleh aturan keamanan Firestore.',
      ),
      'not-found' => const DompetkuException(
        'Data tidak ditemukan di Firestore.',
      ),
      _ => DompetkuException(
        error.message ?? 'Terjadi kesalahan pada Firebase.',
      ),
    };
  }
  return const DompetkuException(
    'Tidak dapat terhubung ke Firebase. Periksa koneksi internet Anda.',
  );
}

class FirestoreUserSeeder {
  FirestoreUserSeeder(this._auth, this._firestore);

  static const Duration _timeout = Duration(seconds: 12);

  final FirebaseAuth _auth;
  final FirebaseFirestore _firestore;
  final Set<String> _seededUids = <String>{};
  final Map<String, Future<void>> _inFlight = <String, Future<void>>{};

  String get currentUserId => _requireUserId(_auth);

  void markSeeded(String uid) {
    _seededUids.add(uid);
  }

  Future<String> ensureSeeded() async {
    final user = _auth.currentUser;
    if (user == null) {
      throw const DompetkuException(
        'Sesi login tidak ditemukan. Silakan masuk ulang.',
      );
    }
    if (!_seededUids.contains(user.uid)) {
      await _inFlight.putIfAbsent(
        user.uid,
        () => _seed(user)
            .timeout(_timeout)
            .whenComplete(() => _inFlight.remove(user.uid)),
      );
    }
    return user.uid;
  }

  Future<void> _seed(User user) async {
    final userRef = _firestore.collection('users').doc(user.uid);
    final profileSnap = await userRef.get().timeout(_timeout);
    final alreadySeeded =
        profileSnap.exists && (profileSnap.data()?['seeded'] as bool? ?? false);
    if (alreadySeeded) {
      _seededUids.add(user.uid);
      return;
    }

    final checks = await Future.wait([
      _walletsRef(_firestore, user.uid).limit(1).get(),
      _categoriesRef(_firestore, user.uid).limit(1).get(),
    ]);
    final existingWallets = checks[0];
    final existingCategories = checks[1];

    final batch = _firestore.batch();
    final trimmedName = user.displayName?.trim() ?? '';
    final fallbackName = (user.email ?? '').split('@').first;
    batch.set(userRef, {
      'email': user.email,
      'full_name': trimmedName.isNotEmpty ? trimmedName : fallbackName,
      'avatar_url': user.photoURL,
      'currency': 'IDR',
      'timezone': DateFormatter.defaultTimezone,
      'seeded': true,
      'created_at': profileSnap.exists
          ? (profileSnap.data()?['created_at'] ?? FieldValue.serverTimestamp())
          : FieldValue.serverTimestamp(),
      'updated_at': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));

    if (existingWallets.docs.isEmpty) {
      final walletDoc = _walletsRef(_firestore, user.uid).doc();
      batch.set(walletDoc, {
        'user_id': user.uid,
        'name': 'Tunai',
        'type': 'cash',
        'initial_balance': 0.0,
        'current_balance': 0.0,
        'color_hex': '#0F766E',
        'icon_name': 'payments',
        'sort_order': 1,
        'is_archived': false,
        'created_at': FieldValue.serverTimestamp(),
        'updated_at': FieldValue.serverTimestamp(),
      });
    }

    if (existingCategories.docs.isEmpty) {
      for (final (name, type, iconName, colorHex, sortOrder)
          in _starterCategories) {
        final categoryDoc = _categoriesRef(_firestore, user.uid).doc();
        batch.set(categoryDoc, {
          'user_id': user.uid,
          'name': name,
          'type': type,
          'icon_name': iconName,
          'color_hex': colorHex,
          'sort_order': sortOrder,
          'is_default': true,
          'is_archived': false,
          'created_at': FieldValue.serverTimestamp(),
          'updated_at': FieldValue.serverTimestamp(),
        });
      }
    }

    await batch.commit();
    _seededUids.add(user.uid);
  }
}

class FirebaseAuthRepository implements AuthRepository {
  FirebaseAuthRepository(this._auth, this._seeder) {
    _authSub = _auth.authStateChanges().listen((user) {
      _emit(_mapUser(user));
    });
  }

  final FirebaseAuth _auth;
  final FirestoreUserSeeder _seeder;
  final StreamController<AppUserProfile?> _authController =
      StreamController<AppUserProfile?>.broadcast();
  late final StreamSubscription<User?> _authSub;
  Future<void>? _googleInitFuture;

  void _emit(AppUserProfile? profile) {
    if (!_authController.isClosed) {
      _authController.add(profile);
    }
  }

  void dispose() {
    unawaited(_authSub.cancel());
    unawaited(_authController.close());
  }

  @override
  AppUserProfile? get currentUser => _mapUser(_auth.currentUser);

  @override
  Stream<AppUserProfile?> watchAuthState() => _authController.stream;

  Future<void> _ensureGoogleInitialized() {
    return _googleInitFuture ??= GoogleSignIn.instance.initialize(
      serverClientId: FirebaseConfig.googleWebClientId,
    );
  }

  @override
  Future<void> signInWithGoogle() async {
    try {
      if (kIsWeb) {
        final provider = GoogleAuthProvider();
        final pwa = IosPwaHelper.detect();
        if (pwa.isIosSafari && pwa.isStandalone) {
          await _auth.signInWithRedirect(provider);
          return;
        }
        try {
          final credential = await _auth.signInWithPopup(provider);
          if (credential.user != null) {
            unawaited(_seeder.ensureSeeded().catchError((_) => ''));
          }
          _emit(_mapUser(credential.user) ?? currentUser);
          return;
        } on FirebaseAuthException catch (error) {
          if (error.code == 'popup-blocked' &&
              FirebaseConfig.resolveWebAuthDomain(Uri.base.host) ==
                  Uri.base.host) {
            await _auth.signInWithRedirect(provider);
            return;
          }
          rethrow;
        }
      }

      if (defaultTargetPlatform != TargetPlatform.android) {
        throw const DompetkuException(
          'Login Google hanya didukung pada Web dan Android.',
        );
      }

      await _ensureGoogleInitialized();
      final account = await GoogleSignIn.instance.authenticate();
      final idToken = account.authentication.idToken;
      if (idToken == null || idToken.isEmpty) {
        throw const DompetkuException(
          'Token Google tidak diterima. Pastikan SHA-1 dan konfigurasi Google Auth sesuai.',
        );
      }

      final credential = await _auth.signInWithCredential(
        GoogleAuthProvider.credential(idToken: idToken),
      );
      if (credential.user != null) {
        unawaited(_seeder.ensureSeeded().catchError((_) => ''));
      }
      _emit(_mapUser(credential.user) ?? currentUser);
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<void> signOut() async {
    try {
      if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
        try {
          await _ensureGoogleInitialized();
          await GoogleSignIn.instance.signOut();
        } catch (_) {
          // Proceed with Firebase sign-out even if local Google session was empty.
        }
      }
      await _auth.signOut();
      _emit(null);
    } catch (error) {
      throw _mapError(error);
    }
  }
}

class FirestoreWalletRepository implements WalletRepository {
  FirestoreWalletRepository(this._firestore, this._seeder);

  final FirebaseFirestore _firestore;
  final FirestoreUserSeeder _seeder;

  @override
  Future<List<Wallet>> fetchWallets({bool includeArchived = false}) async {
    try {
      final userId = _seeder.currentUserId;
      var snapshot = await _walletsRef(
        _firestore,
        userId,
      ).get().timeout(FirestoreUserSeeder._timeout);
      if (snapshot.docs.isEmpty) {
        await _seeder.ensureSeeded();
        snapshot = await _walletsRef(
          _firestore,
          userId,
        ).get().timeout(FirestoreUserSeeder._timeout);
      } else {
        _seeder.markSeeded(userId);
      }
      final items = snapshot.docs
          .map((doc) => Wallet.fromJson(_normalizeWalletData(doc, userId)))
          .where((wallet) => includeArchived || !wallet.isArchived)
          .toList();

      items.sort((a, b) {
        final archivedCmp = (a.isArchived ? 1 : 0).compareTo(
          b.isArchived ? 1 : 0,
        );
        if (archivedCmp != 0) return archivedCmp;
        final sortCmp = a.sortOrder.compareTo(b.sortOrder);
        if (sortCmp != 0) return sortCmp;
        final aTime = a.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0);
        final bTime = b.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0);
        return aTime.compareTo(bTime);
      });
      return items;
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<Wallet> createWallet(WalletInput input) async {
    try {
      final userId = _seeder.currentUserId;
      final name = input.name.trim();
      final docRef = _walletsRef(_firestore, userId).doc();
      await docRef.set({
        'user_id': userId,
        'name': name,
        'type': input.type.dbValue,
        'initial_balance': input.initialBalance,
        'current_balance': input.initialBalance,
        'color_hex': input.colorHex,
        'icon_name': input.iconName,
        'sort_order': 0,
        'is_archived': false,
        'created_at': FieldValue.serverTimestamp(),
        'updated_at': FieldValue.serverTimestamp(),
      });
      final created = await docRef.get();
      return Wallet.fromJson(_normalizeWalletData(created, userId));
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<Wallet> updateWallet(String id, WalletInput input) async {
    try {
      final userId = _seeder.currentUserId;
      final docRef = _walletsRef(_firestore, userId).doc(id);
      final name = input.name.trim();

      return await _firestore.runTransaction((tx) async {
        final snap = await tx.get(docRef);
        final data = snap.data();
        if (!snap.exists || data == null) {
          throw const DompetkuException('Dompet tidak ditemukan.');
        }

        final oldInitial = ((data['initial_balance'] as num?) ?? 0).toDouble();
        final oldCurrent = ((data['current_balance'] as num?) ?? 0).toDouble();
        final nextCurrent = oldCurrent + (input.initialBalance - oldInitial);

        tx.update(docRef, {
          'name': name,
          'type': input.type.dbValue,
          'initial_balance': input.initialBalance,
          'current_balance': nextCurrent,
          'color_hex': input.colorHex,
          'icon_name': input.iconName,
          'updated_at': FieldValue.serverTimestamp(),
        });

        final merged = Map<String, dynamic>.from(data)
          ..addAll({
            'id': snap.id,
            'user_id': userId,
            'name': name,
            'type': input.type.dbValue,
            'initial_balance': input.initialBalance,
            'current_balance': nextCurrent,
            'color_hex': input.colorHex,
            'icon_name': input.iconName,
            'created_at': _parseTimestamp(data['created_at']),
            'updated_at': DateTime.now(),
          });
        return Wallet.fromJson(merged);
      });
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<void> setWalletArchived(String id, bool isArchived) async {
    try {
      final userId = _seeder.currentUserId;
      await _walletsRef(_firestore, userId).doc(id).update({
        'is_archived': isArchived,
        'updated_at': FieldValue.serverTimestamp(),
      });
    } catch (error) {
      throw _mapError(error);
    }
  }
}

class FirestoreCategoryRepository implements CategoryRepository {
  FirestoreCategoryRepository(this._firestore, this._seeder);

  final FirebaseFirestore _firestore;
  final FirestoreUserSeeder _seeder;

  Future<void> _ensureUniqueActiveName(
    String userId,
    String name,
    domain.CategoryType type, {
    String? excludeId,
  }) async {
    final normalized = name.trim().toLowerCase();
    final snap = await _categoriesRef(_firestore, userId).get();
    final hasDuplicate = snap.docs.any((doc) {
      if (doc.id == excludeId) return false;
      final data = doc.data();
      final isArchived = (data['is_archived'] as bool?) ?? false;
      final itemType = domain.CategoryType.fromDb(data['type'] as String?);
      final existingName = ((data['name'] as String?) ?? '')
          .trim()
          .toLowerCase();
      return !isArchived && itemType == type && existingName == normalized;
    });
    if (hasDuplicate) {
      throw const DompetkuException('Data dengan nama yang sama sudah ada.');
    }
  }

  @override
  Future<List<domain.Category>> fetchCategories({
    bool includeArchived = false,
  }) async {
    try {
      final userId = _seeder.currentUserId;
      var snapshot = await _categoriesRef(
        _firestore,
        userId,
      ).get().timeout(FirestoreUserSeeder._timeout);
      if (snapshot.docs.isEmpty) {
        await _seeder.ensureSeeded();
        snapshot = await _categoriesRef(
          _firestore,
          userId,
        ).get().timeout(FirestoreUserSeeder._timeout);
      }
      final items = snapshot.docs
          .map(
            (doc) => domain.Category.fromJson(
              _normalizeCategoryData(doc, userId),
            ),
          )
          .where((cat) => includeArchived || !cat.isArchived)
          .toList();

      items.sort((a, b) {
        final archivedCmp = (a.isArchived ? 1 : 0).compareTo(
          b.isArchived ? 1 : 0,
        );
        if (archivedCmp != 0) return archivedCmp;
        final sortCmp = a.sortOrder.compareTo(b.sortOrder);
        if (sortCmp != 0) return sortCmp;
        return a.name.toLowerCase().compareTo(b.name.toLowerCase());
      });
      return items;
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<domain.Category> createCategory(CategoryInput input) async {
    try {
      final userId = _seeder.currentUserId;
      final name = input.name.trim();
      await _ensureUniqueActiveName(userId, name, input.type);

      final docRef = _categoriesRef(_firestore, userId).doc();
      await docRef.set({
        'user_id': userId,
        'name': name,
        'type': input.type.dbValue,
        'icon_name': input.iconName,
        'color_hex': input.colorHex,
        'sort_order': 0,
        'is_default': false,
        'is_archived': false,
        'created_at': FieldValue.serverTimestamp(),
        'updated_at': FieldValue.serverTimestamp(),
      });
      final created = await docRef.get();
      return domain.Category.fromJson(_normalizeCategoryData(created, userId));
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<domain.Category> updateCategory(String id, CategoryInput input) async {
    try {
      final userId = _seeder.currentUserId;
      final name = input.name.trim();
      final docRef = _categoriesRef(_firestore, userId).doc(id);
      final snap = await docRef.get();
      final data = snap.data();
      if (!snap.exists || data == null) {
        throw const DompetkuException('Kategori tidak ditemukan.');
      }
      final isArchived = (data['is_archived'] as bool?) ?? false;
      if (!isArchived) {
        await _ensureUniqueActiveName(
          userId,
          name,
          input.type,
          excludeId: id,
        );
      }

      await docRef.update({
        'name': name,
        'type': input.type.dbValue,
        'icon_name': input.iconName,
        'color_hex': input.colorHex,
        'updated_at': FieldValue.serverTimestamp(),
      });
      final updated = await docRef.get();
      return domain.Category.fromJson(_normalizeCategoryData(updated, userId));
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<void> setCategoryArchived(String id, bool isArchived) async {
    try {
      final userId = _seeder.currentUserId;
      final docRef = _categoriesRef(_firestore, userId).doc(id);
      if (!isArchived) {
        final snap = await docRef.get();
        final data = snap.data();
        if (snap.exists && data != null) {
          await _ensureUniqueActiveName(
            userId,
            (data['name'] as String?) ?? '',
            domain.CategoryType.fromDb(data['type'] as String?),
            excludeId: id,
          );
        }
      }
      await docRef.update({
        'is_archived': isArchived,
        'updated_at': FieldValue.serverTimestamp(),
      });
    } catch (error) {
      throw _mapError(error);
    }
  }
}

class FirestoreTransactionRepository implements TransactionRepository {
  FirestoreTransactionRepository(this._firestore, this._seeder);

  final FirebaseFirestore _firestore;
  final FirestoreUserSeeder _seeder;

  void _validateInputShape(TransactionInput input) {
    if (input.amount <= 0) {
      throw const DompetkuException('Nominal transaksi harus lebih dari 0.');
    }
    if (input.type == TransactionType.transfer) {
      if (input.destinationWalletId == null ||
          input.destinationWalletId == input.walletId) {
        throw const DompetkuException(
          'Transfer harus memilih dompet tujuan yang berbeda.',
        );
      }
    } else if (input.categoryId == null) {
      throw const DompetkuException(
        'Transaksi pemasukan atau pengeluaran wajib memilih kategori.',
      );
    }
  }

  void _accumulateBalanceDelta(
    Map<String, double> deltas, {
    required String walletId,
    required String? destinationWalletId,
    required TransactionType type,
    required double amount,
    required double multiplier,
  }) {
    final signed = amount * multiplier;
    switch (type) {
      case TransactionType.income:
        deltas[walletId] = (deltas[walletId] ?? 0) + signed;
      case TransactionType.expense:
        deltas[walletId] = (deltas[walletId] ?? 0) - signed;
      case TransactionType.transfer:
        deltas[walletId] = (deltas[walletId] ?? 0) - signed;
        if (destinationWalletId != null) {
          deltas[destinationWalletId] =
              (deltas[destinationWalletId] ?? 0) + signed;
        }
    }
  }

  @override
  Future<List<TransactionItem>> fetchMonthlyTransactions(
    MonthPeriod period,
  ) async {
    try {
      final userId = _seeder.currentUserId;
      final startUtc = Timestamp.fromDate(period.startLocal.toUtc());
      final endUtc = Timestamp.fromDate(period.endExclusiveLocal.toUtc());

      final results = await Future.wait([
        _transactionsRef(_firestore, userId)
            .where('transaction_date', isGreaterThanOrEqualTo: startUtc)
            .where('transaction_date', isLessThan: endUtc)
            .orderBy('transaction_date', descending: true)
            .get(),
        _walletsRef(_firestore, userId).get(),
        _categoriesRef(_firestore, userId).get(),
      ]).timeout(FirestoreUserSeeder._timeout);

      final txDocs = results[0].docs;
      var walletDocs = results[1].docs;
      var categoryDocs = results[2].docs;
      if (walletDocs.isEmpty || categoryDocs.isEmpty) {
        await _seeder.ensureSeeded();
        final seededLookups = await Future.wait([
          if (walletDocs.isEmpty)
            _walletsRef(_firestore, userId).get()
          else
            Future.value(results[1]),
          if (categoryDocs.isEmpty)
            _categoriesRef(_firestore, userId).get()
          else
            Future.value(results[2]),
        ]).timeout(FirestoreUserSeeder._timeout);
        walletDocs = seededLookups[0].docs;
        categoryDocs = seededLookups[1].docs;
      } else {
        _seeder.markSeeded(userId);
      }

      final walletById = {
        for (final doc in walletDocs)
          doc.id: Wallet.fromJson(_normalizeWalletData(doc, userId)),
      };
      final categoryById = {
        for (final doc in categoryDocs)
          doc.id: domain.Category.fromJson(_normalizeCategoryData(doc, userId)),
      };

      final rows = txDocs.map((doc) {
        final createdAt = _parseTimestamp(doc.data()['created_at']);
        return (
          item: _mapTransactionDoc(doc, userId, walletById, categoryById),
          createdAt: createdAt ?? DateTime.fromMillisecondsSinceEpoch(0),
        );
      }).toList();

      rows.sort((a, b) {
        final dateCmp = b.item.transactionDate.compareTo(
          a.item.transactionDate,
        );
        if (dateCmp != 0) return dateCmp;
        return b.createdAt.compareTo(a.createdAt);
      });
      return rows.map((entry) => entry.item).toList();
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<TransactionItem> createTransaction(TransactionInput input) async {
    try {
      _validateInputShape(input);
      final userId = _seeder.currentUserId;
      final trimmedNote = input.note?.trim();
      final noteValue = (trimmedNote == null || trimmedNote.isEmpty)
          ? null
          : trimmedNote;
      final destWalletId = input.type == TransactionType.transfer
          ? input.destinationWalletId
          : null;
      final categoryId = input.type == TransactionType.transfer
          ? null
          : input.categoryId;

      final txRef = _transactionsRef(_firestore, userId).doc();
      return await _firestore.runTransaction((tx) async {
        final walletIds = <String>{input.walletId, ?destWalletId};
        final walletSnaps = <String, DocumentSnapshot<Map<String, dynamic>>>{};
        for (final wId in walletIds) {
          walletSnaps[wId] = await tx.get(_walletsRef(_firestore, userId).doc(wId));
        }

        final catSnap = categoryId == null
            ? null
            : await tx.get(_categoriesRef(_firestore, userId).doc(categoryId));

        final sourceData = walletSnaps[input.walletId]?.data();
        if (!(walletSnaps[input.walletId]?.exists ?? false) ||
            sourceData == null) {
          throw const DompetkuException('Dompet sumber tidak ditemukan.');
        }
        if ((sourceData['is_archived'] as bool?) ?? false) {
          throw const DompetkuException(
            'Tidak dapat mencatat transaksi ke dompet yang sudah diarsipkan.',
          );
        }

        Map<String, dynamic>? destData;
        if (destWalletId != null) {
          destData = walletSnaps[destWalletId]?.data();
          if (!(walletSnaps[destWalletId]?.exists ?? false) || destData == null) {
            throw const DompetkuException('Dompet tujuan tidak ditemukan.');
          }
          if ((destData['is_archived'] as bool?) ?? false) {
            throw const DompetkuException(
              'Tidak dapat mentransfer ke dompet yang sudah diarsipkan.',
            );
          }
        }

        Map<String, dynamic>? catData;
        if (catSnap != null) {
          catData = catSnap.data();
          if (!catSnap.exists || catData == null) {
            throw const DompetkuException('Kategori tidak ditemukan.');
          }
          if ((catData['is_archived'] as bool?) ?? false) {
            throw const DompetkuException(
              'Tidak dapat menggunakan kategori yang sudah diarsipkan.',
            );
          }
          if (catData['type'] != input.type.dbValue) {
            throw const DompetkuException(
              'Tipe kategori tidak cocok dengan tipe transaksi.',
            );
          }
        }

        final deltas = <String, double>{};
        _accumulateBalanceDelta(
          deltas,
          walletId: input.walletId,
          destinationWalletId: destWalletId,
          type: input.type,
          amount: input.amount,
          multiplier: 1,
        );

        for (final entry in deltas.entries) {
          if (entry.value == 0) continue;
          final currentBalance =
              ((walletSnaps[entry.key]!.data()!['current_balance'] as num?) ??
                      0)
                  .toDouble();
          tx.update(_walletsRef(_firestore, userId).doc(entry.key), {
            'current_balance': currentBalance + entry.value,
            'updated_at': FieldValue.serverTimestamp(),
          });
        }

        tx.set(txRef, {
          'user_id': userId,
          'wallet_id': input.walletId,
          'destination_wallet_id': destWalletId,
          'category_id': categoryId,
          'type': input.type.dbValue,
          'amount': input.amount,
          'transaction_date': Timestamp.fromDate(input.transactionDate.toUtc()),
          'note': noteValue,
          'created_at': FieldValue.serverTimestamp(),
          'updated_at': FieldValue.serverTimestamp(),
        });

        return TransactionItem(
          id: txRef.id,
          userId: userId,
          walletId: input.walletId,
          destinationWalletId: destWalletId,
          categoryId: categoryId,
          type: input.type,
          amount: input.amount,
          transactionDate: input.transactionDate,
          note: noteValue,
          walletName: sourceData['name'] as String?,
          destinationWalletName: destData?['name'] as String?,
          categoryName: catData?['name'] as String?,
          categoryIconName: catData?['icon_name'] as String?,
          categoryColorHex: catData?['color_hex'] as String?,
        );
      });
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<TransactionItem> updateTransaction(
    String id,
    TransactionInput input,
  ) async {
    try {
      _validateInputShape(input);
      final userId = _seeder.currentUserId;
      final trimmedNote = input.note?.trim();
      final noteValue = (trimmedNote == null || trimmedNote.isEmpty)
          ? null
          : trimmedNote;
      final destWalletId = input.type == TransactionType.transfer
          ? input.destinationWalletId
          : null;
      final categoryId = input.type == TransactionType.transfer
          ? null
          : input.categoryId;

      final txRef = _transactionsRef(_firestore, userId).doc(id);
      return await _firestore.runTransaction((tx) async {
        final existingSnap = await tx.get(txRef);
        final existingData = existingSnap.data();
        if (!existingSnap.exists || existingData == null) {
          throw const DompetkuException('Transaksi tidak ditemukan.');
        }

        final oldWalletId = existingData['wallet_id'] as String;
        final oldDestWalletId = existingData['destination_wallet_id'] as String?;
        final oldCategoryId = existingData['category_id'] as String?;
        final oldType = TransactionType.fromDb(existingData['type'] as String?);
        final oldAmount = ((existingData['amount'] as num?) ?? 0).toDouble();

        final walletIds = <String>{
          oldWalletId,
          ?oldDestWalletId,
          input.walletId,
          ?destWalletId,
        };
        final walletSnaps = <String, DocumentSnapshot<Map<String, dynamic>>>{};
        for (final wId in walletIds) {
          walletSnaps[wId] = await tx.get(_walletsRef(_firestore, userId).doc(wId));
        }

        final catSnap = categoryId == null
            ? null
            : await tx.get(_categoriesRef(_firestore, userId).doc(categoryId));

        final sourceData = walletSnaps[input.walletId]?.data();
        if (!(walletSnaps[input.walletId]?.exists ?? false) ||
            sourceData == null) {
          throw const DompetkuException('Dompet sumber tidak ditemukan.');
        }
        if (((sourceData['is_archived'] as bool?) ?? false) &&
            input.walletId != oldWalletId) {
          throw const DompetkuException(
            'Tidak dapat memindahkan transaksi ke dompet yang sudah diarsipkan.',
          );
        }

        Map<String, dynamic>? destData;
        if (destWalletId != null) {
          destData = walletSnaps[destWalletId]?.data();
          if (!(walletSnaps[destWalletId]?.exists ?? false) || destData == null) {
            throw const DompetkuException('Dompet tujuan tidak ditemukan.');
          }
          if (((destData['is_archived'] as bool?) ?? false) &&
              destWalletId != oldDestWalletId) {
            throw const DompetkuException(
              'Tidak dapat mentransfer ke dompet yang sudah diarsipkan.',
            );
          }
        }

        Map<String, dynamic>? catData;
        if (catSnap != null) {
          catData = catSnap.data();
          if (!catSnap.exists || catData == null) {
            throw const DompetkuException('Kategori tidak ditemukan.');
          }
          if (((catData['is_archived'] as bool?) ?? false) &&
              categoryId != oldCategoryId) {
            throw const DompetkuException(
              'Tidak dapat menggunakan kategori yang sudah diarsipkan.',
            );
          }
          if (catData['type'] != input.type.dbValue) {
            throw const DompetkuException(
              'Tipe kategori tidak cocok dengan tipe transaksi.',
            );
          }
        }

        final deltas = <String, double>{};
        _accumulateBalanceDelta(
          deltas,
          walletId: oldWalletId,
          destinationWalletId: oldDestWalletId,
          type: oldType,
          amount: oldAmount,
          multiplier: -1,
        );
        _accumulateBalanceDelta(
          deltas,
          walletId: input.walletId,
          destinationWalletId: destWalletId,
          type: input.type,
          amount: input.amount,
          multiplier: 1,
        );

        for (final entry in deltas.entries) {
          if (entry.value == 0) continue;
          final walletData = walletSnaps[entry.key]?.data();
          if (walletData == null) continue;
          final currentBalance =
              ((walletData['current_balance'] as num?) ?? 0).toDouble();
          tx.update(_walletsRef(_firestore, userId).doc(entry.key), {
            'current_balance': currentBalance + entry.value,
            'updated_at': FieldValue.serverTimestamp(),
          });
        }

        tx.update(txRef, {
          'wallet_id': input.walletId,
          'destination_wallet_id': destWalletId,
          'category_id': categoryId,
          'type': input.type.dbValue,
          'amount': input.amount,
          'transaction_date': Timestamp.fromDate(input.transactionDate.toUtc()),
          'note': noteValue,
          'updated_at': FieldValue.serverTimestamp(),
        });

        return TransactionItem(
          id: id,
          userId: userId,
          walletId: input.walletId,
          destinationWalletId: destWalletId,
          categoryId: categoryId,
          type: input.type,
          amount: input.amount,
          transactionDate: input.transactionDate,
          note: noteValue,
          walletName: sourceData['name'] as String?,
          destinationWalletName: destData?['name'] as String?,
          categoryName: catData?['name'] as String?,
          categoryIconName: catData?['icon_name'] as String?,
          categoryColorHex: catData?['color_hex'] as String?,
        );
      });
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<void> deleteTransaction(String id) async {
    try {
      final userId = _seeder.currentUserId;
      final txRef = _transactionsRef(_firestore, userId).doc(id);
      await _firestore.runTransaction((tx) async {
        final snap = await tx.get(txRef);
        final data = snap.data();
        if (!snap.exists || data == null) return;

        final walletId = data['wallet_id'] as String;
        final destWalletId = data['destination_wallet_id'] as String?;
        final type = TransactionType.fromDb(data['type'] as String?);
        final amount = ((data['amount'] as num?) ?? 0).toDouble();

        final walletIds = <String>{walletId, ?destWalletId};
        final walletSnaps = <String, DocumentSnapshot<Map<String, dynamic>>>{};
        for (final wId in walletIds) {
          walletSnaps[wId] = await tx.get(_walletsRef(_firestore, userId).doc(wId));
        }

        final deltas = <String, double>{};
        _accumulateBalanceDelta(
          deltas,
          walletId: walletId,
          destinationWalletId: destWalletId,
          type: type,
          amount: amount,
          multiplier: -1,
        );

        for (final entry in deltas.entries) {
          if (entry.value == 0) continue;
          final walletSnap = walletSnaps[entry.key];
          final walletData = walletSnap?.data();
          if (walletSnap == null || !walletSnap.exists || walletData == null) {
            continue;
          }
          final currentBalance =
              ((walletData['current_balance'] as num?) ?? 0).toDouble();
          tx.update(_walletsRef(_firestore, userId).doc(entry.key), {
            'current_balance': currentBalance + entry.value,
            'updated_at': FieldValue.serverTimestamp(),
          });
        }

        tx.delete(txRef);
      });
    } catch (error) {
      throw _mapError(error);
    }
  }
}

class FirestoreAnalyticsRepository implements AnalyticsRepository {
  FirestoreAnalyticsRepository(this._firestore, this._seeder);

  final FirebaseFirestore _firestore;
  final FirestoreUserSeeder _seeder;

  Future<List<TransactionItem>> _fetchTransactionsInRange(
    String userId,
    DateTime startLocal,
    DateTime endExclusiveLocal,
  ) async {
    final snapshot = await _transactionsRef(_firestore, userId)
        .where(
          'transaction_date',
          isGreaterThanOrEqualTo: Timestamp.fromDate(startLocal.toUtc()),
        )
        .where(
          'transaction_date',
          isLessThan: Timestamp.fromDate(endExclusiveLocal.toUtc()),
        )
        .get()
        .timeout(FirestoreUserSeeder._timeout);

    return snapshot.docs
        .map(
          (doc) => _mapTransactionDoc(
            doc,
            userId,
            const <String, Wallet>{},
            const <String, domain.Category>{},
          ),
        )
        .toList();
  }

  @override
  Future<MonthlySummary> fetchMonthlySummary(MonthPeriod period) async {
    try {
      final userId = _seeder.currentUserId;
      final results = await Future.wait([
        _walletsRef(_firestore, userId).get(),
        _fetchTransactionsInRange(
          userId,
          period.previous.startLocal,
          period.endExclusiveLocal,
        ),
      ]).timeout(FirestoreUserSeeder._timeout);

      var walletSnap = results[0] as QuerySnapshot<Map<String, dynamic>>;
      if (walletSnap.docs.isEmpty) {
        await _seeder.ensureSeeded();
        walletSnap = await _walletsRef(
          _firestore,
          userId,
        ).get().timeout(FirestoreUserSeeder._timeout);
      } else {
        _seeder.markSeeded(userId);
      }
      final transactions = results[1] as List<TransactionItem>;
      final wallets = walletSnap.docs
          .map((doc) => Wallet.fromJson(_normalizeWalletData(doc, userId)))
          .toList();

      return AnalyticsAggregator.computeMonthlySummary(
        period: period,
        wallets: wallets,
        transactions: transactions,
      );
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<List<MonthlyCashflowPoint>> fetchCashflowTrend(
    MonthPeriod endPeriod, {
    int months = 6,
  }) async {
    try {
      final userId = _seeder.currentUserId;
      var oldestPeriod = endPeriod;
      for (int i = 1; i < months; i++) {
        oldestPeriod = oldestPeriod.previous;
      }

      final transactions = await _fetchTransactionsInRange(
        userId,
        oldestPeriod.startLocal,
        endPeriod.endExclusiveLocal,
      );

      return AnalyticsAggregator.computeCashflowTrend(
        endPeriod: endPeriod,
        transactions: transactions,
        months: months,
      );
    } catch (error) {
      throw _mapError(error);
    }
  }

  @override
  Future<List<CategoryBreakdownItem>> fetchCategoryBreakdown(
    MonthPeriod period,
    domain.CategoryType type,
  ) async {
    try {
      final userId = _seeder.currentUserId;
      final results = await Future.wait([
        _categoriesRef(_firestore, userId).get(),
        _fetchTransactionsInRange(
          userId,
          period.startLocal,
          period.endExclusiveLocal,
        ),
      ]).timeout(FirestoreUserSeeder._timeout);

      var categorySnap = results[0] as QuerySnapshot<Map<String, dynamic>>;
      if (categorySnap.docs.isEmpty) {
        await _seeder.ensureSeeded();
        categorySnap = await _categoriesRef(
          _firestore,
          userId,
        ).get().timeout(FirestoreUserSeeder._timeout);
      }
      final transactions = results[1] as List<TransactionItem>;
      final categories = categorySnap.docs
          .map(
            (doc) => domain.Category.fromJson(
              _normalizeCategoryData(doc, userId),
            ),
          )
          .toList();

      return AnalyticsAggregator.computeCategoryBreakdown(
        period: period,
        type: type,
        categories: categories,
        transactions: transactions,
      );
    } catch (error) {
      throw _mapError(error);
    }
  }
}
