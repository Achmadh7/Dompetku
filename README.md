<div align="center">

# 💰 Dompetku

### Smart Multi-Wallet Personal Finance Manager

[![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)](https://github.com/yourusername/dompetku/releases)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Web%20%7C%20Android-lightgrey.svg)]()
[![Android](https://img.shields.io/badge/Android-8.0%2B-3DDC84.svg?logo=android)]()

**[Features](#-features)** • **[Tech Stack](#-tech-stack)** • **[Getting Started](#-getting-started)** • **[Documentation](#-documentation)**

</div>

## 📖 Overview

**Dompetku** is a comprehensive personal finance management application designed for the Indonesian market. Track your income, expenses, bills, installments, and savings goals across multiple wallets—all with offline support, real-time sync, and powerful analytics.

### Key Highlights

- 🏦 **Multi-wallet management** - Cash, bank accounts, e-wallets, savings, and more
- 📊 **Smart budgeting** - Set category limits with real-time tracking and warnings
- 📱 **Cross-platform** - Seamless experience on web (PWA) and Android
- 🔒 **Secure & private** - Firebase Authentication with optional PIN lock
- ✈️ **Offline-first** - Continue working without internet, auto-sync when back online
- 📈 **Rich analytics** - Visual insights with interactive charts and Excel exports

---

## ✨ Features

### 🏠 Dashboard & Transactions

- **Smart Dashboard** with privacy toggle, balance overview, and KPI cards
- **6-month cashflow chart** with visual income/expense tracking
- **Quick actions** for recording income and expenses
- **Transaction history** with search and filters
- **Budget alerts** and upcoming bills/installments tracker
- **Indonesian keyword auto-categorization** for easy transaction entry

### 💼 Multi-Wallet Management

- Support for **5 wallet types**: Cash, Bank, E-wallet, Savings, and Other
- **Multi-currency support** (default: IDR)
- Archive and restore wallets
- Real-time balance calculations across all wallets

### 📅 Bills, Installments & Savings Goals

- **Recurring Bills** - Track monthly obligations with due dates and payment history
- **Installment Plans** - Manage weekly or monthly payment schedules
- **Savings Goals** - Set targets with progress tracking and estimated monthly savings

### 📊 Budgets & Analytics

- **Category Budgets** - Set monthly spending limits per category
- **Real-time tracking** with daily safe-to-spend calculations
- **Visual analytics** - Interactive charts showing income/expense proportions
- **Month-over-month comparison** for expense categories
- **Excel export** - Multi-sheet reports with custom date ranges and filters

### 🔐 Security & Privacy

- **Firebase Authentication** - Email/Password and Google Sign-In
- **PIN lock protection** with industry-standard encryption
- **Owner-only data access** enforced by Firestore security rules
- **Offline-first architecture** with automatic sync
- **Local data management** - Full reset or account deletion options

---

## 🛠 Tech Stack

| Category | Technology |
| --- | --- |
| **Frontend** | React 19 • TypeScript 5.8 • React Router 7 • Vite 8 |
| **Backend** | Firebase 11 (Authentication, Firestore, Hosting) |
| **Mobile** | Capacitor 9 • Android SDK (API 26+) |
| **UI/UX** | Custom Design System • Lucide Icons |
| **Storage** | Cloud Firestore • IndexedDB • PWA Service Worker |
| **Testing** | Vitest • Testing Library • GitHub Actions CI/CD |

---

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ and npm
- Firebase CLI (`npm install -g firebase-tools`)
- Android Studio (for Android development)

### Quick Start

```bash
# Clone the repository
git clone https://github.com/yourusername/dompetku.git
cd dompetku

# Install dependencies
npm install

# Start development server
npm run dev
```

The app will be available at `http://localhost:8080`

### Available Scripts

```bash
npm run dev          # Start development server
npm run build        # Build for production
npm test             # Run tests
npm run cap:sync     # Sync to Android platform
```

### Firebase Setup

1. Create a Firebase project at [Firebase Console](https://console.firebase.google.com)
2. Enable Authentication (Email/Password and Google)
3. Create a Firestore database
4. Update Firebase config in `src/lib/firebase.ts`

For detailed setup instructions, see [docs/SETUP.md](docs/SETUP.md)

---

## 📚 Documentation

- 📘 **[Architecture](docs/ARCHITECTURE.md)** - System design and patterns (English)
- 📗 **[Arsitektur](docs/arsitektur.md)** - Desain sistem dan pola (Bahasa Indonesia)
- 📝 **[Changelog](CHANGELOG.md)** - Version history and release notes
- 🔒 **Security** - Firestore security rules in [`firestore.rules`](firestore.rules)

---

## 🔐 Data & Privacy

Your privacy is a priority:

- **Your data, your control** - All data stored in your Firebase project
- **Owner-only access** - Firestore rules enforce strict access control
- **No data sharing** - Zero external data transmission
- **Offline-first** - Works without internet, syncs when online
- **Local encryption** - Optional PIN lock for device security
- **Full control** - Export, reset, or delete your data anytime

---

## 💡 FAQ

<details>
<summary><strong>What happens when I record a transaction offline?</strong></summary>

Transactions are stored locally and automatically synced to the cloud when you're back online.
</details>

<details>
<summary><strong>Can I use this for my own project?</strong></summary>

Yes! Dompetku is open source under MIT License. Fork it, customize it, and deploy to your own Firebase project.
</details>

<details>
<summary><strong>What languages are supported?</strong></summary>

Currently the UI is in Bahasa Indonesia. Multi-language support is planned for future versions.
</details>

<details>
<summary><strong>Is my financial data secure?</strong></summary>

Yes. All data is stored in your Firebase project with owner-only access rules. Optional PIN lock adds an extra layer of security.
</details>

---

## 🤝 Contributing

Contributions are welcome! Here's how you can help:

- 🐛 **Report bugs** - Open an issue with steps to reproduce
- 💡 **Suggest features** - Share your ideas for improvements
- 🔧 **Submit PRs** - Fix bugs or add new features
- 📚 **Improve docs** - Help make documentation better
- 🌐 **Translations** - Add support for more languages

### Development Workflow

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Make your changes and add tests
4. Run tests (`npm test`)
5. Commit your changes (`git commit -m 'Add amazing feature'`)
6. Push to your fork (`git push origin feature/amazing-feature`)
7. Open a Pull Request

---

## 📄 License

This project is licensed under the **MIT License** - see the [LICENSE](LICENSE) file for details.

---

<div align="center">

**[⬆ Back to Top](#-dompetku)**

Made with ❤️ by [Achmad Hidayaullah](https://github.com/yourusername)

If you find this project useful, please consider giving it a ⭐

</div>
