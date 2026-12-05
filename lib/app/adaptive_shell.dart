import 'dart:ui' show ImageFilter;

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/data/app_providers.dart';
import '../core/network/connectivity_provider.dart';
import '../core/widgets/state_views.dart';
import '../features/transactions/presentation/transaction_form_sheet.dart';

typedef _ShellTab = ({String title, IconData icon, IconData activeIcon});

class AdaptiveShell extends ConsumerStatefulWidget {
  const AdaptiveShell({super.key, required this.navigationShell});

  static const pillDockKey = ValueKey('floating_pill_dock');
  static const mobileDockKey = ValueKey('mobile_floating_dock');

  final StatefulNavigationShell navigationShell;

  @override
  ConsumerState<AdaptiveShell> createState() => _AdaptiveShellState();
}

class _AdaptiveShellState extends ConsumerState<AdaptiveShell> {
  bool _desktopRailExtended = true;

  static const List<_ShellTab> _tabs = [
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
      title: 'Kategori',
      icon: Icons.category_outlined,
      activeIcon: Icons.category_rounded,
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
    final size = MediaQuery.sizeOf(context);
    final isCompact = size.width < 600;
    final isDesktop = size.width >= 1024;
    final currentTitle = _tabs[currentIndex].title;

    if (isCompact) {
      return Scaffold(
        extendBody: true,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              if (!isOnline) const OfflineBanner(),
              _FloatingHeaderBar(title: currentTitle, isCompact: true),
              Expanded(child: widget.navigationShell),
            ],
          ),
        ),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () => showTransactionForm(context),
          icon: const Icon(Icons.add_rounded),
          label: const Text('Catat'),
        ),
        bottomNavigationBar: _MobileFloatingDock(
          key: AdaptiveShell.mobileDockKey,
          tabs: _tabs,
          currentIndex: currentIndex,
          onSelectTab: _onSelectTab,
        ),
      );
    }

    final extended = isDesktop && _desktopRailExtended;

    return Scaffold(
      body: SafeArea(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Anchor Pill Dock at top-left so its top edge aligns with the header and Beranda workspace.
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 0, 16),
              child: _FloatingPillDock(
                key: AdaptiveShell.pillDockKey,
                tabs: _tabs,
                currentIndex: currentIndex,
                extended: extended,
                canToggle: isDesktop,
                maxHeight: (size.height - 32).clamp(240.0, 900.0),
                onToggleExtended: () => setState(
                  () => _desktopRailExtended = !_desktopRailExtended,
                ),
                onAddTransaction: () => showTransactionForm(context),
                onSelectTab: _onSelectTab,
              ),
            ),
            Expanded(
              child: Column(
                children: [
                  if (!isOnline) const OfflineBanner(),
                  _FloatingHeaderBar(title: currentTitle, isCompact: false),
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

class _GlassSurface extends StatelessWidget {
  const _GlassSurface({
    required this.borderRadius,
    required this.padding,
    required this.child,
    this.brandRim = false,
  });

  final double borderRadius;
  final EdgeInsetsGeometry padding;
  final Widget child;
  final bool brandRim;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final radius = BorderRadius.circular(borderRadius);
    final surfaceColor = isDark
        ? const Color(0xBA121B19)
        : const Color(0xCEFFFFFF);
    final borderColor = brandRim
        ? (isDark ? const Color(0x575EEAD4) : const Color(0x470F766E))
        : (isDark ? const Color(0x28FFFFFF) : const Color(0x240F172A));

    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: [
          BoxShadow(
            color: isDark
                ? Colors.black.withValues(alpha: 0.40)
                : const Color(0xFF0F172A).withValues(alpha: 0.11),
            blurRadius: 28,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: radius,
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: radius,
              color: surfaceColor,
              gradient: brandRim
                  ? LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [
                        isDark
                            ? const Color(0x2214B8A6)
                            : const Color(0x140F766E),
                        Colors.transparent,
                      ],
                      stops: const [0.0, 0.55],
                    )
                  : null,
              border: Border.all(color: borderColor),
            ),
            child: Padding(padding: padding, child: child),
          ),
        ),
      ),
    );
  }
}

class _FloatingHeaderBar extends StatelessWidget {
  const _FloatingHeaderBar({required this.title, required this.isCompact});

  final String title;
  final bool isCompact;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final header = _GlassSurface(
      borderRadius: 18,
      padding: EdgeInsets.symmetric(
        horizontal: isCompact ? 16 : 20,
        vertical: isCompact ? 12 : 13,
      ),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: theme.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
                letterSpacing: -0.3,
              ),
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );

    if (isCompact) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
        child: header,
      );
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 16, 24, 0),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 1180),
          child: header,
        ),
      ),
    );
  }
}

class _FloatingPillDock extends StatelessWidget {
  const _FloatingPillDock({
    super.key,
    required this.tabs,
    required this.currentIndex,
    required this.extended,
    required this.canToggle,
    required this.maxHeight,
    required this.onToggleExtended,
    required this.onAddTransaction,
    required this.onSelectTab,
  });

  final List<_ShellTab> tabs;
  final int currentIndex;
  final bool extended;
  final bool canToggle;
  final double maxHeight;
  final VoidCallback onToggleExtended;
  final VoidCallback onAddTransaction;
  final ValueChanged<int> onSelectTab;

  @override
  Widget build(BuildContext context) {
    final targetWidth = extended ? 244.0 : 76.0;

    return AnimatedContainer(
      duration: const Duration(milliseconds: 220),
      curve: Curves.easeOutCubic,
      width: targetWidth,
      constraints: BoxConstraints(maxHeight: maxHeight),
      child: _GlassSurface(
        borderRadius: 28,
        brandRim: true,
        padding: EdgeInsets.symmetric(
          horizontal: extended ? 12 : 10,
          vertical: 14,
        ),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final showLabels = constraints.maxWidth >= 150;
            return SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _buildHeaderRow(context, showLabels),
                  const SizedBox(height: 14),
                  _buildAddButton(context, showLabels),
                  const SizedBox(height: 14),
                  for (var i = 0; i < tabs.length; i++) ...[
                    _PillNavItem(
                      tab: tabs[i],
                      selected: i == currentIndex,
                      showLabel: showLabels,
                      onTap: () => onSelectTab(i),
                    ),
                    if (i < tabs.length - 1) const SizedBox(height: 6),
                  ],
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildHeaderRow(BuildContext context, bool showLabels) {
    final theme = Theme.of(context);
    final brandMark = Container(
      width: 36,
      height: 36,
      decoration: BoxDecoration(
        color: theme.colorScheme.primary,
        borderRadius: BorderRadius.circular(11),
      ),
      child: Icon(
        Icons.account_balance_wallet_rounded,
        size: 19,
        color: theme.colorScheme.onPrimary,
      ),
    );

    if (!showLabels) {
      if (!canToggle) {
        return Center(child: brandMark);
      }
      return Center(
        child: Semantics(
          button: true,
          toggled: false,
          label: 'Perluas menu',
          child: IconButton(
            onPressed: onToggleExtended,
            tooltip: 'Perluas menu',
            icon: const Icon(Icons.menu_rounded),
          ),
        ),
      );
    }

    return Row(
      children: [
        brandMark,
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            'Dompetku',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
              letterSpacing: -0.2,
            ),
            overflow: TextOverflow.ellipsis,
          ),
        ),
        if (canToggle)
          Semantics(
            button: true,
            toggled: true,
            label: 'Ciutkan menu',
            child: IconButton(
              onPressed: onToggleExtended,
              tooltip: 'Ciutkan menu',
              icon: const Icon(Icons.menu_open_rounded),
            ),
          ),
      ],
    );
  }

  Widget _buildAddButton(BuildContext context, bool showLabels) {
    final scheme = Theme.of(context).colorScheme;
    if (showLabels) {
      return FilledButton.icon(
        onPressed: onAddTransaction,
        style: FilledButton.styleFrom(
          minimumSize: const Size(double.infinity, 46),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
        icon: const Icon(Icons.add_rounded, size: 20),
        label: const Text('Catat transaksi'),
      );
    }

    return Center(
      child: Tooltip(
        message: 'Catat transaksi',
        child: FilledButton(
          onPressed: onAddTransaction,
          style: FilledButton.styleFrom(
            minimumSize: const Size(48, 46),
            padding: EdgeInsets.zero,
            backgroundColor: scheme.primary,
            foregroundColor: scheme.onPrimary,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
          ),
          child: const Icon(Icons.add_rounded, size: 22),
        ),
      ),
    );
  }
}

class _PillNavItem extends StatelessWidget {
  const _PillNavItem({
    required this.tab,
    required this.selected,
    required this.showLabel,
    required this.onTap,
  });

  final _ShellTab tab;
  final bool selected;
  final bool showLabel;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final activeAccent = isDark
        ? const Color(0xFF5EEAD4)
        : theme.colorScheme.primary;
    final activeBg = isDark
        ? const Color(0x2814B8A6)
        : const Color(0x1C0F766E);
    final activeBorder = isDark
        ? const Color(0x575EEAD4)
        : const Color(0x470F766E);
    final foreground = selected
        ? activeAccent
        : theme.colorScheme.onSurfaceVariant;

    final item = Semantics(
      button: true,
      selected: selected,
      label: tab.title,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(13),
          hoverColor: isDark
              ? const Color(0x185EEAD4)
              : const Color(0x140F766E),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            curve: Curves.easeOutCubic,
            constraints: const BoxConstraints(minHeight: 44),
            padding: EdgeInsets.symmetric(
              horizontal: showLabel ? 13 : 0,
              vertical: 10,
            ),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(13),
              color: selected ? activeBg : Colors.transparent,
              border: Border.all(
                color: selected ? activeBorder : Colors.transparent,
              ),
            ),
            child: showLabel
                ? Row(
                    children: [
                      Icon(
                        selected ? tab.activeIcon : tab.icon,
                        size: 20,
                        color: foreground,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          tab.title,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: foreground,
                            fontWeight: selected
                                ? FontWeight.w600
                                : FontWeight.w500,
                          ),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  )
                : Center(
                    child: Icon(
                      selected ? tab.activeIcon : tab.icon,
                      size: 21,
                      color: foreground,
                    ),
                  ),
          ),
        ),
      ),
    );

    if (showLabel) return item;
    return Tooltip(message: tab.title, child: item);
  }
}

class _MobileFloatingDock extends StatelessWidget {
  const _MobileFloatingDock({
    super.key,
    required this.tabs,
    required this.currentIndex,
    required this.onSelectTab,
  });

  final List<_ShellTab> tabs;
  final int currentIndex;
  final ValueChanged<int> onSelectTab;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final activeAccent = isDark
        ? const Color(0xFF5EEAD4)
        : theme.colorScheme.primary;
    final activeBg = isDark
        ? const Color(0x2814B8A6)
        : const Color(0x1C0F766E);

    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        child: _GlassSurface(
          borderRadius: 22,
          brandRim: true,
          padding: const EdgeInsets.all(6),
          child: Row(
            children: [
              for (var i = 0; i < tabs.length; i++)
                Expanded(
                  child: Material(
                    color: Colors.transparent,
                    child: InkWell(
                      onTap: () => onSelectTab(i),
                      borderRadius: BorderRadius.circular(16),
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 160),
                        curve: Curves.easeOutCubic,
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(16),
                          color: i == currentIndex
                              ? activeBg
                              : Colors.transparent,
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              i == currentIndex
                                  ? tabs[i].activeIcon
                                  : tabs[i].icon,
                              size: 21,
                              color: i == currentIndex
                                  ? activeAccent
                                  : theme.colorScheme.onSurfaceVariant,
                            ),
                            const SizedBox(height: 3),
                            Text(
                              tabs[i].title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.labelSmall?.copyWith(
                                color: i == currentIndex
                                    ? activeAccent
                                    : theme.colorScheme.onSurfaceVariant,
                                fontWeight: i == currentIndex
                                    ? FontWeight.w600
                                    : FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
