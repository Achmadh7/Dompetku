import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/data/app_providers.dart';
import '../core/network/connectivity_provider.dart';
import '../core/widgets/state_views.dart';
import '../features/transactions/presentation/transaction_form_sheet.dart';

class AdaptiveShell extends ConsumerStatefulWidget {
  const AdaptiveShell({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  @override
  ConsumerState<AdaptiveShell> createState() => _AdaptiveShellState();
}

class _AdaptiveShellState extends ConsumerState<AdaptiveShell> {
  bool _desktopRailExtended = true;

  static const List<({String title, IconData icon, IconData activeIcon})>
  _tabs = [
    (
      title: 'Beranda',
      icon: Icons.home_outlined,
      activeIcon: Icons.home_rounded,
    ),
    (
      title: 'Analitik',
      icon: Icons.bar_chart_outlined,
      activeIcon: Icons.bar_chart_rounded,
    ),
    (
      title: 'Dompet',
      icon: Icons.account_balance_wallet_outlined,
      activeIcon: Icons.account_balance_wallet_rounded,
    ),
    (
      title: 'Pengaturan',
      icon: Icons.settings_outlined,
      activeIcon: Icons.settings_rounded,
    ),
  ];

  void _onSelectTab(int index) {
    widget.navigationShell.goBranch(
      index,
      initialLocation: index == widget.navigationShell.currentIndex,
    );
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(realtimeSyncProvider);
    final isOnline = ref.watch(isOnlineProvider);
    final currentIndex = widget.navigationShell.currentIndex;
    final width = MediaQuery.sizeOf(context).width;
    final isCompact = width < 600;
    final isDesktop = width >= 1024;
    final currentTitle = _tabs[currentIndex].title;

    if (isCompact) {
      return Scaffold(
        appBar: AppBar(title: Text(currentTitle)),
        body: SafeArea(
          child: Column(
            children: [
              if (!isOnline) const OfflineBanner(),
              Expanded(child: widget.navigationShell),
            ],
          ),
        ),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () => showTransactionForm(context),
          icon: const Icon(Icons.add_rounded),
          label: const Text('Catat'),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: currentIndex,
          onDestinationSelected: _onSelectTab,
          destinations: _tabs
              .map(
                (tab) => NavigationDestination(
                  icon: Icon(tab.icon),
                  selectedIcon: Icon(tab.activeIcon),
                  label: tab.title,
                ),
              )
              .toList(),
        ),
      );
    }

    final extended = isDesktop && _desktopRailExtended;
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      body: SafeArea(
        child: Row(
          children: [
            NavigationRail(
              selectedIndex: currentIndex,
              onDestinationSelected: _onSelectTab,
              extended: extended,
              labelType: extended
                  ? NavigationRailLabelType.none
                  : NavigationRailLabelType.all,
              leading: Padding(
                padding: const EdgeInsets.fromLTRB(8, 12, 8, 16),
                child: Column(
                  children: [
                    if (isDesktop) ...[
                      Align(
                        alignment: extended
                            ? Alignment.centerRight
                            : Alignment.center,
                        child: Semantics(
                          button: true,
                          toggled: extended,
                          label: extended ? 'Ciutkan menu' : 'Perluas menu',
                          child: IconButton(
                            onPressed: () => setState(
                              () =>
                                  _desktopRailExtended = !_desktopRailExtended,
                            ),
                            tooltip: extended ? 'Ciutkan menu' : 'Perluas menu',
                            icon: Icon(
                              extended
                                  ? Icons.menu_open_rounded
                                  : Icons.menu_rounded,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                    ],
                    if (extended)
                      FloatingActionButton.extended(
                        onPressed: () => showTransactionForm(context),
                        icon: const Icon(Icons.add_rounded),
                        label: const Text('Catat transaksi'),
                      )
                    else
                      FloatingActionButton(
                        onPressed: () => showTransactionForm(context),
                        tooltip: 'Catat transaksi',
                        child: const Icon(Icons.add_rounded),
                      ),
                  ],
                ),
              ),
              destinations: _tabs
                  .map(
                    (tab) => NavigationRailDestination(
                      icon: Icon(tab.icon),
                      selectedIcon: Icon(tab.activeIcon),
                      label: Text(tab.title),
                    ),
                  )
                  .toList(),
            ),
            VerticalDivider(width: 1, color: scheme.outlineVariant),
            Expanded(
              child: Column(
                children: [
                  if (!isOnline) const OfflineBanner(),
                  AppBar(title: Text(currentTitle)),
                  Expanded(child: widget.navigationShell),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
