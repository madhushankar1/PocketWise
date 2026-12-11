/** Static reference data used across the app. */

export const DEFAULT_CATEGORIES = [
  // Expense categories
  { id: "food", name: "Food and Dining", icon: "🍽️", type: "expense", color: "#f97316" },
  { id: "transport", name: "Transportation", icon: "🚌", type: "expense", color: "#0ea5e9" },
  { id: "shopping", name: "Shopping", icon: "🛍️", type: "expense", color: "#ec4899" },
  { id: "education", name: "Education", icon: "🎓", type: "expense", color: "#8b5cf6" },
  { id: "entertainment", name: "Entertainment", icon: "🎬", type: "expense", color: "#f43f5e" },
  { id: "healthcare", name: "Healthcare", icon: "🩺", type: "expense", color: "#10b981" },
  { id: "bills", name: "Bills and Utilities", icon: "💡", type: "expense", color: "#eab308" },
  { id: "rent", name: "Rent", icon: "🏠", type: "expense", color: "#6366f1" },
  { id: "travel", name: "Travel", icon: "✈️", type: "expense", color: "#06b6d4" },
  { id: "subscriptions", name: "Subscriptions", icon: "📺", type: "expense", color: "#a855f7" },
  { id: "personal_care", name: "Personal Care", icon: "💆", type: "expense", color: "#14b8a6" },
  { id: "others", name: "Others", icon: "📦", type: "expense", color: "#64748b" },
  // Income categories
  { id: "salary", name: "Salary", icon: "💼", type: "income", color: "#059669" },
  { id: "freelance", name: "Freelance", icon: "💻", type: "income", color: "#0d9488" },
  { id: "business", name: "Business", icon: "🏢", type: "income", color: "#2563eb" },
  { id: "investments", name: "Investments", icon: "📈", type: "income", color: "#7c3aed" },
  { id: "gifts", name: "Gifts", icon: "🎁", type: "income", color: "#db2777" },
  { id: "refunds", name: "Refunds", icon: "↩️", type: "income", color: "#0891b2" },
  { id: "other_income", name: "Other Income", icon: "💰", type: "income", color: "#65a30d" }
];

/** Fallback category ids used when a custom category is deleted. */
export const FALLBACK_CATEGORY = { expense: "others", income: "other_income" };

export const PAYMENT_METHODS = [
  { id: "cash", label: "Cash" },
  { id: "upi", label: "UPI" },
  { id: "debit_card", label: "Debit Card" },
  { id: "credit_card", label: "Credit Card" },
  { id: "bank_transfer", label: "Bank Transfer" }
];

export const CURRENCIES = [
  { code: "INR", locale: "en-IN", label: "Indian Rupee (₹)" },
  { code: "USD", locale: "en-US", label: "US Dollar ($)" },
  { code: "EUR", locale: "en-IE", label: "Euro (€)" },
  { code: "GBP", locale: "en-GB", label: "British Pound (£)" },
  { code: "AED", locale: "en-AE", label: "UAE Dirham (AED)" },
  { code: "SGD", locale: "en-SG", label: "Singapore Dollar (S$)" },
  { code: "AUD", locale: "en-AU", label: "Australian Dollar (A$)" },
  { code: "CAD", locale: "en-CA", label: "Canadian Dollar (C$)" },
  { code: "JPY", locale: "ja-JP", label: "Japanese Yen (¥)" }
];

export const CATEGORY_ICON_CHOICES = [
  "🍽️", "☕", "🍕", "🛒", "🚌", "🚗", "⛽", "🛍️", "👕", "🎓", "📚", "🎬", "🎮", "🎵",
  "🩺", "💊", "💡", "📱", "🌐", "🏠", "🔧", "✈️", "🏖️", "📺", "💆", "💇", "🏋️", "🐶",
  "👶", "🎁", "❤️", "💼", "💻", "📈", "💰", "🏦", "🧾", "📦"
];

export const CATEGORY_COLORS = [
  "#f97316", "#ef4444", "#ec4899", "#a855f7", "#6366f1", "#2563eb", "#0ea5e9",
  "#06b6d4", "#14b8a6", "#10b981", "#65a30d", "#eab308", "#64748b"
];

export const RECURRENCE = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" }
];

export const LIMITS = {
  titleMax: 100,
  descriptionMax: 500,
  amountMax: 1_000_000_000,
  categoryNameMax: 40,
  receiptMaxBytes: 5 * 1024 * 1024,
  maxRecurringBackfill: 400
};

export const BUDGET_WARN_PCT = 80;
